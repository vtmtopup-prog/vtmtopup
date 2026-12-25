import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { recordWebhookEvent, logProviderEvent } from "@/lib/providers/logger";
import { evaluateShellBatch, normalizeShellError } from "@/lib/providers/shell";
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

    const { duplicate } = await recordWebhookEvent("shell", orderId, body);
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
    const batchEval = evaluateShellBatch(body.content);
    const topOk = body.status === "success" || body.status === true;
    const deliveryStatus =
      !topOk && batchEval.succeeded === 0 ? "Failed" : batchEval.deliveryStatus;

    timeline.push({
      status: deliveryStatus,
      note: `Shell webhook: ${deliveryStatus} (${batchEval.succeeded} ok, ${batchEval.failed} failed)`,
      actor: "webhook:shell",
      at: new Date().toISOString(),
    });

    await logProviderEvent({
      provider: "shell-webhook",
      orderId,
      mode: "webhook",
      requestSummary: { orderId },
      responseBody: body,
      statusCode: 200,
      ok: deliveryStatus === "Completed",
    });

    const mappedError =
      batchEval.details.length > 0 ? normalizeShellError(batchEval.details[0]) : "";

    await orderRef.update({
      deliveryStatus,
      status:
        deliveryStatus === "Completed"
          ? "completed"
          : deliveryStatus === "Partial"
          ? "partial"
          : "fulfillment_failed",
      verifiedNickname: body.nickname || existing.verifiedNickname || "",
      batchSummary: { succeeded: batchEval.succeeded, failed: batchEval.failed },
      providerResponse: body,
      timeline,
      ...(mappedError ? { errorMessage: mappedError } : {}),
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
        mappedError || "Shell webhook reported failure"
      );
    }

    await writeAuditLog(
      "Webhook",
      "webhook@system",
      "WEBHOOK_SHELL_PROCESSED",
      `Order ${orderId} deliveryStatus → ${deliveryStatus}`,
      deliveryStatus === "Completed" ? "success" : "warning"
    );

    return NextResponse.json({ status: true, orderId, deliveryStatus });
  } catch (err) {
    console.error("[WEBHOOK_SHELL] Error:", err);
    return NextResponse.json({ status: false, message: "Webhook processing failed." }, { status: 500 });
  }
}
