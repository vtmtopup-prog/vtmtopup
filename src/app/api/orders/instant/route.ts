import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { dispatchShellTopup } from "@/lib/providers/shell";
import { dispatchFreeFireLikes } from "@/lib/providers/ff-likes";
import { dispatchUnipinRedeem } from "@/lib/providers/unipin";
import { deductWalletAtomic, refundWalletAtomic } from "@/lib/wallet";
import { writeAuditLog } from "@/lib/admin-auth";

function mapShellPackage(slug: string, packageName: string): { code: string; packageCode: string; qty: number } {
  const s = slug.toLowerCase();
  const p = packageName.toLowerCase();

  if (s.includes("weekly-lite") || p.includes("lite")) {
    const qtyMatch = p.match(/(\d+)\s*x/);
    const qty = qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 1;
    return { code: "shell", packageCode: "lite", qty };
  }
  if (p.includes("full")) return { code: "shell", packageCode: "lvlfull", qty: 1 };
  const lvlMatch = p.match(/level\s*(\d+)/);
  if (lvlMatch) return { code: "shell", packageCode: `lvl${lvlMatch[1]}`, qty: 1 };
  return { code: "shell", packageCode: "lite", qty: 1 };
}

function parsePriceValue(priceStr: string): number {
  const num = Number(String(priceStr || "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const slug = String(body?.slug || "").trim();
    const packageId = String(body?.packageId || "").trim();
    const packageName = String(body?.packageName || "").trim();
    const playerId = String(body?.playerId || "").trim();
    const qty = Math.max(1, Math.min(10, Number(body?.qty || 1)));
    const paymentMethod = String(body?.paymentMethod || "Instant Pay").trim();
    const idempotencyKey = String(body?.idempotencyKey || "").trim();

    if (!slug || (!packageId && !packageName) || !playerId) {
      return NextResponse.json(
        { status: false, message: "Product, package, and Player UID are required." },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    // 1. Always calculate real package price on the backend from RTDB /products/{slug}
    const prodSnap = await db.ref(`products/${slug}`).get();
    if (!prodSnap.exists()) {
      return NextResponse.json({ status: false, message: "Product not found." }, { status: 404 });
    }
    const product = prodSnap.val() || {};
    if (product.active === false) {
      return NextResponse.json({ status: false, message: "This product is currently unavailable." }, { status: 403 });
    }

    const options: any[] = Array.isArray(product.rechargeOptions) ? product.rechargeOptions : [];
    const matchedOpt = options.find(
      (o) => (packageId && o.id === packageId) || (packageName && o.name === packageName)
    );
    if (!matchedOpt) {
      return NextResponse.json({ status: false, message: "Selected package not found." }, { status: 404 });
    }

    const unitPrice = parsePriceValue(matchedOpt.price);
    if (unitPrice <= 0) {
      return NextResponse.json({ status: false, message: "Invalid package price configuration." }, { status: 400 });
    }
    const serverAmount = unitPrice * qty;
    const resolvedPackageName = String(matchedOpt.name || packageName);

    // 2. Duplicate order prevention via idempotencyKey
    const safeIdem = idempotencyKey ? idempotencyKey.replace(/[.#$\[\]\/]/g, "_") : "";
    if (safeIdem) {
      const idemSnap = await db.ref(`orderIdempotency/${safeIdem}`).get();
      if (idemSnap.exists()) {
        const existingOrderId = idemSnap.val()?.orderId;
        if (existingOrderId) {
          const existingOrder = (await db.ref(`orders/${existingOrderId}`).get()).val() || {};
          return NextResponse.json({
            status: existingOrder.status !== "fulfillment_failed",
            duplicate: true,
            orderId: existingOrderId,
            deliveryStatus: existingOrder.deliveryStatus || "Processing",
            message: "Duplicate request ignored; returning existing order.",
          });
        }
      }
    }

    // 3. Determine Payment Method & Authenticate Wallet Pay users server-side
    const isWalletPay = paymentMethod.toLowerCase().includes("wallet");
    let verifiedUid = "guest";
    let verifiedName = String(body?.userName || "Customer").trim();
    let verifiedEmail = "";

    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

    if (token) {
      const decoded = await getAdminAuth().verifyIdToken(token).catch(() => null);
      if (decoded) {
        verifiedUid = decoded.uid;
        verifiedEmail = decoded.email || "";
        verifiedName = decoded.name || verifiedEmail.split("@")[0] || verifiedName;
      }
    }

    if (isWalletPay && verifiedUid === "guest") {
      return NextResponse.json(
        { status: false, message: "Wallet Pay ব্যবহার করতে অনুগ্রহ করে লগইন করুন।" },
        { status: 401 }
      );
    }

    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");
    const lowerSlug = slug.toLowerCase();
    const lowerPkg = resolvedPackageName.toLowerCase();

    const isLikes = lowerSlug.includes("ff-id-like") || lowerPkg.includes("like");
    const isShell =
      lowerSlug.includes("weekly-lite") ||
      lowerSlug.includes("level-up-pass") ||
      lowerPkg.includes("weekly lite") ||
      lowerPkg.includes("level up");

    const providerType = isLikes ? "likes" : isShell ? "shell" : "unipin";

    // 4. Create unique order ID and atomically deduct Wallet balance (if Wallet Pay)
    const orderRef = db.ref("orders").push();
    const orderId = orderRef.key!;

    if (isWalletPay) {
      const deductKey = safeIdem ? `buy_${safeIdem}` : `buy_${orderId}`;
      const deduct = await deductWalletAtomic(verifiedUid, serverAmount, deductKey, {
        orderId,
        userName: verifiedName,
        userEmail: verifiedEmail,
        note: `Top-up purchase: ${product.name} - ${resolvedPackageName}`,
      });

      if (!deduct.ok && deduct.insufficient) {
        return NextResponse.json(
          {
            status: false,
            message: `পর্যাপ্ত ওয়ালেট ব্যালেন্স নেই! প্রয়োজন ৳${serverAmount}, আপনার ব্যালেন্স ৳${deduct.newBalance}।`,
          },
          { status: 402 }
        );
      }
    }

    // 5. For UniPin-backed products, atomically reserve `qty` Available voucher(s)
    const reservedIds: string[] = [];
    const reservedCodes: string[] = [];

    if (providerType === "unipin") {
      const vouchersSnap = await db.ref("vouchers").get();
      const allVouchers = vouchersSnap.exists() ? (vouchersSnap.val() as Record<string, any>) : {};
      const pkgNum = lowerPkg.match(/\d+/)?.[0] || "";

      const matchingKeys = Object.entries(allVouchers)
        .filter(([, v]) => {
          if (v?.status !== "Available") return false;
          const denom = String(v?.denomination || "").toLowerCase().trim();
          if (!denom || denom === "standard") return true;
          if (lowerPkg.includes(denom) || denom.includes(lowerPkg)) return true;
          if (pkgNum && denom.includes(pkgNum)) return true;
          if (lowerPkg.includes("weekly") && denom.includes("weekly")) return true;
          if (lowerPkg.includes("monthly") && denom.includes("monthly")) return true;
          return false;
        })
        .map(([k]) => k);

      for (const key of matchingKeys) {
        if (reservedIds.length >= qty) break;
        const tx = await db.ref(`vouchers/${key}`).transaction((cur) => {
          if (cur === null) return { _probe: true };
          if (cur.status !== "Available") return;
          return { ...cur, status: "Reserved", updatedAt: Date.now() };
        });
        if (tx.committed && tx.snapshot.val()) {
          reservedIds.push(key);
          reservedCodes.push(String(tx.snapshot.val().code || ""));
        }
      }

      if (reservedIds.length < qty) {
        for (const id of reservedIds) {
          await db.ref(`vouchers/${id}`).update({ status: "Available", updatedAt: ServerValue.TIMESTAMP });
        }

        await orderRef.set({
          type: "unipin",
          slug,
          item: `${product.name || slug} - ${resolvedPackageName}`,
          packageName: resolvedPackageName,
          qty,
          amount: serverAmount,
          uid: playerId,
          userId: verifiedUid,
          user: verifiedName,
          method: isWalletPay ? "Wallet Balance" : paymentMethod,
          trxId: `REQ-${orderId.slice(-6).toUpperCase()}`,
          noVoucherStock: true,
          paymentStatus: isWalletPay ? "Paid" : "Pending",
          deliveryStatus: "Pending",
          status: "Pending",
          createdAt: ServerValue.TIMESTAMP,
          updatedAt: ServerValue.TIMESTAMP,
        });

        if (safeIdem) {
          await db.ref(`orderIdempotency/${safeIdem}`).set({ orderId, createdAt: ServerValue.TIMESTAMP });
        }

        return NextResponse.json({
          status: true,
          orderId,
          providerType: "unipin",
          deliveryStatus: "Pending",
          noVoucherStock: true,
          message: "অর্ডার প্লেস হয়েছে! ভাউচার স্টক না থাকায় অর্ডারটি Pending অবস্থায় আছে।",
        });
      }
    }

    // 6. Save Processing order & idempotency record
    await orderRef.set({
      type: providerType,
      slug,
      item: `${product.name || slug} - ${resolvedPackageName}`,
      packageName: resolvedPackageName,
      qty,
      amount: serverAmount,
      uid: playerId,
      userId: verifiedUid,
      user: verifiedName,
      method: isWalletPay ? "Wallet Balance" : paymentMethod,
      trxId: `AUTO-${orderId.slice(-6).toUpperCase()}`,
      ...(reservedIds.length ? { voucherIds: reservedIds, voucherCodes: reservedCodes } : {}),
      paymentStatus: isWalletPay ? "Paid" : "Pending",
      deliveryStatus: "Processing",
      status: "processing",
      createdAt: ServerValue.TIMESTAMP,
      updatedAt: ServerValue.TIMESTAMP,
    });

    if (safeIdem) {
      await db.ref(`orderIdempotency/${safeIdem}`).set({ orderId, createdAt: ServerValue.TIMESTAMP });
    }

    // 7. Dispatch to configured top-up provider
    let deliveryStatus: string = "Failed";
    let ok = false;
    let message = "";
    let providerResponse: any = null;
    let nickname = "";

    if (providerType === "shell") {
      const mapped = mapShellPackage(lowerSlug, lowerPkg);
      const res = await dispatchShellTopup({
        orderId,
        playerId,
        code: mapped.code,
        packageCode: mapped.packageCode,
        qty: mapped.qty * qty,
        autocodeUrl: `${baseUrl}/api/webhooks/shell`,
      });
      ok = res.ok;
      deliveryStatus = res.deliveryStatus;
      message = res.message;
      providerResponse = res.providerResponse;
      nickname = res.nickname || "";
    } else if (providerType === "likes") {
      const likeAmount = parseInt(lowerPkg.match(/\d+/)?.[0] || "100", 10);
      const res = await dispatchFreeFireLikes({
        orderId,
        uid: playerId,
        likeAmount,
        callbackUrl: `${baseUrl}/api/webhooks/freefire-likes`,
      });
      ok = res.ok;
      deliveryStatus = res.deliveryStatus;
      message = res.message;
      providerResponse = res.providerResponse;
      nickname = res.playerNickname || "";
    } else {
      const res = await dispatchUnipinRedeem({
        orderId,
        playerId,
        codes: reservedCodes,
        webhookUrl: `${baseUrl}/api/webhooks/unipin`,
      });
      ok = res.ok;
      deliveryStatus = res.deliveryStatus;
      message = res.message;
      providerResponse = res.providerResponse;
      nickname = res.nickname || "";

      for (const item of res.batchResults || []) {
        const idx = reservedCodes.indexOf(item.uc);
        if (idx >= 0) {
          await db.ref(`vouchers/${reservedIds[idx]}`).update({
            status: item.ok ? "Used" : "Failed",
            redemptionDetail: item.detail,
            orderId,
            updatedAt: ServerValue.TIMESTAMP,
          });
        }
      }
    }

    const finalStatus =
      deliveryStatus === "Completed"
        ? "completed"
        : deliveryStatus === "Partial"
        ? "partial"
        : deliveryStatus === "Processing"
        ? "processing"
        : "fulfillment_failed";

    await orderRef.update({
      deliveryStatus,
      status: finalStatus,
      verifiedNickname: nickname,
      providerResponse: providerResponse ?? null,
      ...(ok ? {} : { errorMessage: message }),
      ...(deliveryStatus === "Completed" ? { completedAt: ServerValue.TIMESTAMP } : {}),
      updatedAt: ServerValue.TIMESTAMP,
    });

    // 8. On confirmed failure with Wallet Pay, refund wallet exactly once; on Completed, increment lifetimeSpend
    if (deliveryStatus === "Failed" && isWalletPay && verifiedUid !== "guest") {
      await refundWalletAtomic(verifiedUid, serverAmount, orderId, message || "Provider delivery failed");
    } else if (deliveryStatus === "Completed" && verifiedUid !== "guest") {
      await db.ref(`users/${verifiedUid}/lifetimeSpend`).transaction((cur) => Number(cur || 0) + serverAmount);
    }

    await writeAuditLog(
      "System",
      "auto@system",
      `INSTANT_${providerType.toUpperCase()}`,
      `Order ${orderId}: ${deliveryStatus}`,
      ok ? "success" : "error"
    );

    return NextResponse.json({
      status: ok,
      orderId,
      providerType,
      deliveryStatus,
      nickname,
      message,
    });
  } catch (err) {
    console.error("[ORDERS_INSTANT_POST] Error:", err);
    return NextResponse.json({ status: false, message: "Order processing failed." }, { status: 500 });
  }
}
