import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { dispatchUnipinRedeem } from "@/lib/providers/unipin";
import { writeAuditLog } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const packageName = String(body?.packageName || "").trim();
    const qty = Math.max(1, Math.min(10, Number(body?.qty || 1)));
    const amount = Number(body?.amount || 0);
    const playerId = String(body?.playerId || "").trim();
    const paymentMethod = String(body?.paymentMethod || "wallet").trim();
    const userId = String(body?.userId || "guest").trim();
    const userName = String(body?.userName || "Customer").trim();
    const trxId = String(body?.trxId || "").trim();

    if (!packageName || amount <= 0) {
      return NextResponse.json(
        { status: false, message: "Valid packageName and amount are required." },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    // 1. Atomically reserve `qty` Available vouchers from RTDB /vouchers
    const vouchersSnap = await db.ref("vouchers").get();
    const allVouchers = vouchersSnap.exists() ? (vouchersSnap.val() as Record<string, any>) : {};

    const pkgLower = packageName.toLowerCase();
    const pkgNum = pkgLower.match(/\d+/)?.[0] || "";

    const matchingKeys = Object.entries(allVouchers)
      .filter(([, v]) => {
        if (v?.status !== "Available") return false;
        const denom = String(v?.denomination || "").toLowerCase().trim();
        if (!denom || denom === "standard") return true;
        if (pkgLower.includes(denom) || denom.includes(pkgLower)) return true;
        if (pkgNum && denom.includes(pkgNum)) return true;
        if (pkgLower.includes("weekly") && denom.includes("weekly")) return true;
        if (pkgLower.includes("monthly") && denom.includes("monthly")) return true;
        return false;
      })
      .map(([k]) => k);

    const reservedIds: string[] = [];
    const reservedCodes: string[] = [];

    for (const key of matchingKeys) {
      if (reservedIds.length >= qty) break;
      const vRef = db.ref(`vouchers/${key}`);
      const tx = await vRef.transaction((current) => {
        if (current === null) return { _probe: true };
        if (current.status !== "Available") return;
        return {
          ...current,
          status: "Reserved",
          updatedAt: Date.now(),
        };
      });
      if (tx.committed && tx.snapshot.val()) {
        reservedIds.push(key);
        reservedCodes.push(String(tx.snapshot.val().code || ""));
      }
    }

    if (reservedIds.length < qty) {
      // Rollback any partial reservation
      for (const id of reservedIds) {
        await db.ref(`vouchers/${id}`).update({ status: "Available", updatedAt: ServerValue.TIMESTAMP });
      }
      return NextResponse.json(
        {
          status: false,
          message: `Insufficient UniPin voucher stock (needed ${qty}, available ${reservedIds.length}).`,
        },
        { status: 409 }
      );
    }

    // 2. Create order in RTDB /orders
    const orderRef = db.ref("orders").push();
    const orderId = orderRef.key!;
    const isWallet = paymentMethod.toLowerCase().includes("wallet");

    const orderPayload = {
      type: "unipin",
      item: `${packageName} x${qty}`,
      packageName,
      qty,
      amount,
      uid: playerId,
      userId,
      user: userName,
      method: paymentMethod,
      trxId: trxId || `UP-${orderId.slice(-6).toUpperCase()}`,
      voucherIds: reservedIds,
      voucherCodes: reservedCodes,
      paymentStatus: isWallet ? "Paid" : "Pending",
      deliveryStatus: "Pending",
      status: isWallet ? "payment_verified" : "pending_verification",
      createdAt: ServerValue.TIMESTAMP,
      updatedAt: ServerValue.TIMESTAMP,
    };

    await orderRef.set(orderPayload);

    // Attach orderId to reserved vouchers
    for (const id of reservedIds) {
      await db.ref(`vouchers/${id}`).update({ orderId, updatedAt: ServerValue.TIMESTAMP });
    }

    // 3. If paid & Player UID provided, immediately trigger UniPin Auto Redeem
    if (isWallet && playerId) {
      const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");
      const redeem = await dispatchUnipinRedeem({
        orderId,
        playerId,
        codes: reservedCodes,
        webhookUrl: `${baseUrl}/api/webhooks/unipin`,
      });

      // Update each voucher status if synchronous batch returned
      for (const item of redeem.batchResults || []) {
        const idx = reservedCodes.indexOf(item.uc);
        if (idx >= 0) {
          await db.ref(`vouchers/${reservedIds[idx]}`).update({
            status: item.ok ? "Used" : "Failed",
            redemptionDetail: item.detail,
            updatedAt: ServerValue.TIMESTAMP,
          });
        }
      }

      const finalStatus =
        redeem.deliveryStatus === "Completed"
          ? "completed"
          : redeem.deliveryStatus === "Partial"
          ? "partial"
          : redeem.deliveryStatus === "Processing"
          ? "processing"
          : "fulfillment_failed";

      await orderRef.update({
        deliveryStatus: redeem.deliveryStatus,
        status: finalStatus,
        verifiedNickname: redeem.nickname || "",
        providerResponse: redeem.providerResponse ?? null,
        ...(redeem.deliveryStatus === "Completed" ? { completedAt: ServerValue.TIMESTAMP } : {}),
        updatedAt: ServerValue.TIMESTAMP,
      });

      await writeAuditLog("System", "system", "UNIPIN_AUTO_REDEEM", `Order ${orderId}: ${redeem.deliveryStatus}`, redeem.ok ? "success" : "error");

      return NextResponse.json({
        status: redeem.ok,
        orderId,
        deliveryStatus: redeem.deliveryStatus,
        nickname: redeem.nickname || "",
        message: redeem.message,
      });
    }

    return NextResponse.json({
      status: true,
      orderId,
      deliveryStatus: "Pending",
      message: "UniPin order created and awaiting payment verification.",
    });
  } catch (err) {
    console.error("[ORDERS_UNIPIN_POST] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to process UniPin order." }, { status: 500 });
  }
}
