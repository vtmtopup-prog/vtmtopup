import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { dispatchShellTopup } from "@/lib/providers/shell";
import { dispatchFreeFireLikes } from "@/lib/providers/ff-likes";
import { dispatchUnipinRedeem } from "@/lib/providers/unipin";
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

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const slug = String(body?.slug || "").trim();
    const productName = String(body?.productName || "").trim();
    const packageName = String(body?.packageName || "").trim();
    const playerId = String(body?.playerId || "").trim();
    const amount = Number(body?.amount || 0);
    const qty = Math.max(1, Number(body?.qty || 1));
    const paymentMethod = String(body?.paymentMethod || "Instant Pay").trim();
    const userId = String(body?.userId || "guest").trim();
    const userName = String(body?.userName || "Customer").trim();

    if (!slug || !packageName || !playerId) {
      return NextResponse.json(
        { status: false, message: "Product, package, and Player UID are required." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");
    const lowerSlug = slug.toLowerCase();
    const lowerPkg = packageName.toLowerCase();

    const isLikes = lowerSlug.includes("ff-id-like") || lowerPkg.includes("like");
    const isShell =
      lowerSlug.includes("weekly-lite") ||
      lowerSlug.includes("level-up-pass") ||
      lowerPkg.includes("weekly lite") ||
      lowerPkg.includes("level up");

    const providerType = isLikes ? "likes" : isShell ? "shell" : "unipin";

    // For UniPin-backed products, atomically reserve `qty` Available voucher(s)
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
        reservedIds.length = 0;
        reservedCodes.length = 0;

        // No matching UniPin voucher in stock -> still place order as Pending for Admin
        const pendingRef = db.ref("orders").push();
        const pendingOrderId = pendingRef.key!;
        await pendingRef.set({
          type: "unipin",
          slug,
          item: `${productName || slug} - ${packageName}`,
          packageName,
          qty,
          amount,
          uid: playerId,
          userId,
          user: userName,
          method: paymentMethod,
          trxId: `REQ-${pendingOrderId.slice(-6).toUpperCase()}`,
          noVoucherStock: true,
          paymentStatus: "Pending",
          deliveryStatus: "Pending",
          status: "Pending",
          createdAt: ServerValue.TIMESTAMP,
          updatedAt: ServerValue.TIMESTAMP,
        });

        await writeAuditLog(
          "System",
          "auto@system",
          "ORDER_PENDING_NO_VOUCHER",
          `Order ${pendingOrderId} placed as Pending (no voucher stock for ${packageName})`,
          "warning"
        );

        return NextResponse.json({
          status: true,
          orderId: pendingOrderId,
          providerType: "unipin",
          deliveryStatus: "Pending",
          noVoucherStock: true,
          message: "অর্ডার প্লেস হয়েছে! ভাউচার স্টক না থাকায় অর্ডারটি Pending অবস্থায় আছে।",
        });
      }
    }

    // Create order in RTDB immediately (no Admin approval needed)
    const orderRef = db.ref("orders").push();
    const orderId = orderRef.key!;

    await orderRef.set({
      type: providerType,
      slug,
      item: `${productName || slug} - ${packageName}`,
      packageName,
      qty,
      amount,
      uid: playerId,
      userId,
      user: userName,
      method: paymentMethod,
      trxId: `AUTO-${orderId.slice(-6).toUpperCase()}`,
      ...(reservedIds.length ? { voucherIds: reservedIds, voucherCodes: reservedCodes } : {}),
      paymentStatus: "Paid",
      deliveryStatus: "Processing",
      status: "processing",
      createdAt: ServerValue.TIMESTAMP,
      updatedAt: ServerValue.TIMESTAMP,
    });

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

    await writeAuditLog("System", "auto@system", `INSTANT_${providerType.toUpperCase()}`, `Order ${orderId}: ${deliveryStatus}`, ok ? "success" : "error");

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
