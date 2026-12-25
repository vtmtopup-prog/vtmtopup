import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { recordWebhookEvent, logProviderEvent } from "@/lib/providers/logger";
import { evaluateUnipinBatch } from "@/lib/providers/unipin";
import { writeAuditLog } from "@/lib/admin-auth";
import { refundWalletAtomic } from "@/lib/wallet";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ status: false, message: "Invalid JSON payload." }, { status: 400 });
    }

    const orderId = String(body.orderid || body.orderId || "").trim();
    if (!orderId) {
      return NextResponse.json({ status: false, message: "Missing orderid." }, { status: 400 });
    }

    const { duplicate } = await recordWebhookEvent("unipin", orderId, body);
    if (duplicate) {
      return NextResponse.json({ status: true, duplicate: true, message: "Callback already processed." });
    }

    const db = getAdminDb();
    const orderRef = db.ref(`orders/${orderId}`);
    const snap = await orderRef.get();
    if (!snap.exists()) {
      return NextResponse.json({ status: false, message: "Order not found." }, { status: 404 });
    }

    const existing = snap.val() || {};
    const timeline = Array.isArray(existing.timeline) ? [...existing.timeline] : [];
    const batchEval = evaluateUnipinBatch(body.content);
    const deliveryStatus =
      body.status === "partial" ? "Partial" : batchEval.deliveryStatus;

    // Update each voucher individually in RTDB /vouchers
    const allVouchersSnap = await db.ref("vouchers").get();
    const allVouchers = allVouchersSnap.exists() ? (allVouchersSnap.val() as Record<string, any>) : {};
    for (const item of batchEval.results) {
      if (!item.uc) continue;
      const match = Object.entries(allVouchers).find(([, v]) => v?.code === item.uc);
      if (match) {
        const [key] = match;
        await db.ref(`vouchers/${key}`).update({
          status: item.ok ? "Used" : "Failed",
          redemptionDetail: item.detail,
          orderId,
          updatedAt: ServerValue.TIMESTAMP,
        });
      }
    }

    timeline.push({
      status: deliveryStatus,
      note: `UniPin webhook: ${deliveryStatus}`,
      actor: "webhook:unipin",
      at: new Date().toISOString(),
    });

    await logProviderEvent({
      provider: "unipin-webhook",
      orderId,
      mode: "webhook",
      requestSummary: { orderId },
      responseBody: body,
      statusCode: 200,
      ok: deliveryStatus === "Completed",
    });

    await orderRef.update({
      deliveryStatus,
      status:
        deliveryStatus === "Completed"
          ? "completed"
          : deliveryStatus === "Partial"
          ? "partial"
          : "fulfillment_failed",
      providerResponse: body,
      timeline,
      ...(deliveryStatus === "Completed"
        ? { completedAt: ServerValue.TIMESTAMP, fulfilledAt: ServerValue.TIMESTAMP }
        : {}),
      updatedAt: ServerValue.TIMESTAMP,
    });

    if (
      deliveryStatus === "Failed" &&
      existing.paymentStatus === "Paid" &&
      String(existing.method || "").toLowerCase().includes("wallet") &&
      existing.userId &&
      existing.userId !== "guest"
    ) {
      await refundWalletAtomic(
        existing.userId,
        Number(existing.amount || 0),
        orderId,
        "UniPin webhook reported failure"
      );
    }

    await writeAuditLog(
      "Webhook",
      "webhook@system",
      "WEBHOOK_UNIPIN_PROCESSED",
      `Order ${orderId} deliveryStatus → ${deliveryStatus}`,
      deliveryStatus === "Completed" ? "success" : "warning"
    );

    return NextResponse.json({ status: true, orderId, deliveryStatus });
  } catch (err) {
    console.error("[WEBHOOK_UNIPIN] Error:", err);
    return NextResponse.json({ status: false, message: "Webhook processing failed." }, { status: 500 });
  }
}
