import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { dispatchFreeFireLikes } from "@/lib/providers/ff-likes";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const orderId = body?.orderId?.toString().trim();

    if (!orderId) {
      return NextResponse.json({ status: false, message: "orderId is required." }, { status: 400 });
    }

    const db = getAdminDb();
    const orderRef = db.ref(`orders/${orderId}`);

    let txError = "";
    const txResult = await orderRef.transaction((current) => {
      if (current === null) return { _probe: true };
      if (current._probe) {
        txError = "ORDER_NOT_FOUND";
        return;
      }
      if (current.deliveryStatus === "Completed" || current.status === "completed") {
        txError = "ALREADY_COMPLETED";
        return;
      }
      if (current.status !== "payment_verified" && current.paymentStatus !== "Paid") {
        txError = "PAYMENT_NOT_VERIFIED";
        return;
      }
      return {
        ...current,
        status: "processing",
        deliveryStatus: "Processing",
        fulfillmentStartedAt: Date.now(),
        updatedAt: Date.now(),
      };
    });

    if (txError === "ORDER_NOT_FOUND") {
      return NextResponse.json({ status: false, message: "Order not found." }, { status: 404 });
    }
    if (txError === "ALREADY_COMPLETED") {
      return NextResponse.json({ status: false, message: "Order is already completed." }, { status: 409 });
    }
    if (txError === "PAYMENT_NOT_VERIFIED" || !txResult.committed) {
      return NextResponse.json({ status: false, message: "Order payment is not verified." }, { status: 403 });
    }

    const orderData = txResult.snapshot.val();
    const uid = String(orderData.uid || "").trim();
    const likeAmount = Number(orderData.likesAmount || orderData.qty || 0);
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");

    const result = await dispatchFreeFireLikes({
      orderId,
      uid,
      likeAmount,
      callbackUrl: `${baseUrl}/api/webhooks/freefire-likes`,
    });

    await orderRef.update({
      deliveryStatus: result.deliveryStatus,
      status:
        result.deliveryStatus === "Completed"
          ? "completed"
          : result.deliveryStatus === "Processing"
          ? "processing"
          : "fulfillment_failed",
      awaitingWebhook: result.mode === "async" && result.ok,
      likesBefore: result.likesBefore ?? null,
      likesAfter: result.likesAfter ?? null,
      providerResponse: result.providerResponse ?? null,
      ...(result.ok ? {} : { errorMessage: result.message }),
      ...(result.deliveryStatus === "Completed"
        ? { completedAt: ServerValue.TIMESTAMP, fulfilledAt: ServerValue.TIMESTAMP }
        : {}),
      updatedAt: ServerValue.TIMESTAMP,
    });

    return NextResponse.json(
      {
        status: result.ok,
        awaitingWebhook: result.mode === "async" && result.ok,
        deliveryStatus: result.deliveryStatus,
        message: result.message,
        data: result.providerResponse,
      },
      { status: result.mode === "async" && result.ok ? 202 : result.ok ? 200 : 400 }
    );
  } catch (err) {
    console.error("[FULFILL_LIKES] Error:", err);
    return NextResponse.json({ status: false, message: "Internal server error." }, { status: 500 });
  }
}
