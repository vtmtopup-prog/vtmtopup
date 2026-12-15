import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { dispatchShellTopup } from "@/lib/providers/shell";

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
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");
    const result = await dispatchShellTopup({
      orderId,
      playerId: String(orderData.uid || orderData.playerid || ""),
      code: String(orderData.code || "shell"),
      packageCode: String(orderData.packageCode || orderData.package || ""),
      qty: Number(orderData.qty || 1),
      autocodeUrl: `${baseUrl}/api/webhooks/shell`,
    });

    await orderRef.update({
      deliveryStatus: result.deliveryStatus,
      status:
        result.deliveryStatus === "Completed"
          ? "completed"
          : result.deliveryStatus === "Partial"
          ? "partial"
          : result.deliveryStatus === "Processing"
          ? "processing"
          : "fulfillment_failed",
      verifiedNickname: result.nickname || orderData.playerName || "",
      providerResponse: result.providerResponse ?? null,
      ...(result.ok ? {} : { errorMessage: result.message }),
      ...(result.deliveryStatus === "Completed"
        ? { completedAt: ServerValue.TIMESTAMP, fulfilledAt: ServerValue.TIMESTAMP }
        : {}),
      updatedAt: ServerValue.TIMESTAMP,
    });

    return NextResponse.json(
      { status: result.ok, deliveryStatus: result.deliveryStatus, message: result.message, data: result.providerResponse },
      { status: result.deliveryStatus === "Processing" ? 202 : result.ok ? 200 : 400 }
    );
  } catch (err) {
    console.error("[FULFILL_SHELL] Error:", err);
    return NextResponse.json({ status: false, message: "Internal server error." }, { status: 500 });
  }
}
