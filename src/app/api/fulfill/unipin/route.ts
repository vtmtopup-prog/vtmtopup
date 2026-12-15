import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { dispatchUnipinRedeem } from "@/lib/providers/unipin";
import { requireAdmin, writeAuditLog } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "orders.write");
  if (error || !admin) return error!;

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
      if (current.paymentStatus !== "Paid" && current.status !== "payment_verified") {
        txError = "PAYMENT_NOT_VERIFIED";
        return;
      }
      return {
        ...current,
        deliveryStatus: "Processing",
        status: "processing",
        updatedAt: Date.now(),
      };
    });

    if (txError === "ORDER_NOT_FOUND") {
      return NextResponse.json({ status: false, message: "Order not found." }, { status: 404 });
    }
    if (txError === "ALREADY_COMPLETED") {
      return NextResponse.json({ status: false, message: "Order already completed." }, { status: 409 });
    }
    if (txError === "PAYMENT_NOT_VERIFIED" || !txResult.committed) {
      return NextResponse.json({ status: false, message: "Payment is not verified." }, { status: 403 });
    }

    const orderData = txResult.snapshot.val();
    const codes: string[] = Array.isArray(orderData.voucherCodes)
      ? orderData.voucherCodes
      : String(orderData.code || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

    if (codes.length === 0) {
      return NextResponse.json(
        { status: false, message: "No UniPin voucher codes attached to this order." },
        { status: 400 }
      );
    }

    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, "");
    const result = await dispatchUnipinRedeem({
      orderId,
      playerId: String(orderData.uid || ""),
      codes,
      webhookUrl: `${baseUrl}/api/webhooks/unipin`,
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
      providerResponse: result.providerResponse ?? null,
      ...(result.deliveryStatus === "Completed" ? { completedAt: ServerValue.TIMESTAMP } : {}),
      updatedAt: ServerValue.TIMESTAMP,
    });

    await writeAuditLog(
      admin.name,
      admin.email,
      "UNIPIN_FULFILL",
      `Order ${orderId} UniPin result: ${result.deliveryStatus}`,
      result.ok ? "success" : "error"
    );

    return NextResponse.json({
      status: result.ok,
      deliveryStatus: result.deliveryStatus,
      message: result.message,
    });
  } catch (err) {
    console.error("[FULFILL_UNIPIN] Error:", err);
    return NextResponse.json({ status: false, message: "Internal server error." }, { status: 500 });
  }
}
