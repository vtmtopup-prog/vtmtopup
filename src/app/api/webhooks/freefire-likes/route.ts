import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { recordWebhookEvent, logProviderEvent } from "@/lib/providers/logger";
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

    const { duplicate } = await recordWebhookEvent("freefire-likes", orderId, body);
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
    const isSuccess = body.status === "success" || body.status === true;
    const deliveryStatus = isSuccess ? "Completed" : "Failed";

    timeline.push({
      status: deliveryStatus,
      note: isSuccess
        ? `Likes webhook completed (${body?.data?.total_likes_sent || ""} likes)`
        : `Likes webhook failed: ${body?.message || "Unknown"}`,
      actor: "webhook:freefire-likes",
      at: new Date().toISOString(),
    });

    await logProviderEvent({
      provider: "ff-likes-webhook",
      orderId,
      mode: "webhook",
      requestSummary: { orderId },
      responseBody: body,
      statusCode: 200,
      ok: isSuccess,
    });

    await orderRef.update({
      deliveryStatus,
      status: isSuccess ? "completed" : "fulfillment_failed",
      awaitingWebhook: false,
      likesBefore: body?.data?.before_like_command ?? null,
      likesAfter: body?.data?.after_command ?? null,
      totalLikesSent: body?.data?.total_likes_sent ?? null,
      missionTime: body?.data?.mission_time ?? null,
      providerResponse: body,
      timeline,
      ...(isSuccess ? { completedAt: ServerValue.TIMESTAMP, fulfilledAt: ServerValue.TIMESTAMP } : {}),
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
        "Likes webhook reported failure"
      );
    }

    await writeAuditLog(
      "Webhook",
      "webhook@system",
      "WEBHOOK_LIKES_PROCESSED",
      `Order ${orderId} deliveryStatus → ${deliveryStatus}`,
      isSuccess ? "success" : "error"
    );

    return NextResponse.json({ status: true, orderId, deliveryStatus });
  } catch (err) {
    console.error("[WEBHOOK_FF_LIKES] Error:", err);
    return NextResponse.json({ status: false, message: "Webhook processing failed." }, { status: 500 });
  }
}
