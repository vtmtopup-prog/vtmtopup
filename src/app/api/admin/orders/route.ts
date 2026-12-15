import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { requireAdmin, writeAuditLog } from "@/lib/admin-auth";

const ALLOWED_STATUSES = [
  "Pending",
  "Processing",
  "Completed",
  "Failed",
  "Cancelled",
  "Refunded",
  "pending_payment",
  "pending_verification",
  "payment_verified",
  "processing",
  "completed",
  "partial",
  "fulfillment_failed",
  "cancelled",
];

export async function PATCH(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "orders.write");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const orderId = body?.orderId?.toString().trim();
    const nextStatus = body?.status?.toString().trim();
    const adminNote = body?.adminNote?.toString().trim();

    if (!orderId) {
      return NextResponse.json({ status: false, message: "orderId is required." }, { status: 400 });
    }
    if (nextStatus && !ALLOWED_STATUSES.includes(nextStatus)) {
      return NextResponse.json({ status: false, message: "Invalid order status." }, { status: 400 });
    }

    const db = getAdminDb();
    const orderRef = db.ref(`orders/${orderId}`);

    const txResult = await orderRef.transaction((current) => {
      if (current === null) return { _probe: true };
      if (current._probe) return;
      const timeline = Array.isArray(current.timeline) ? [...current.timeline] : [];
      timeline.push({
        status: nextStatus || current.status,
        note: adminNote || `Status updated to ${nextStatus || current.status}`,
        actor: admin.email,
        at: new Date().toISOString(),
      });

      return {
        ...current,
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(adminNote !== undefined ? { adminNote } : {}),
        timeline,
        updatedAt: Date.now(),
      };
    });

    if (!txResult.committed || txResult.snapshot.val() === null) {
      return NextResponse.json({ status: false, message: "Order not found." }, { status: 404 });
    }

    await writeAuditLog(
      admin.name,
      admin.email,
      "ORDER_UPDATED",
      `Order ${orderId} updated${nextStatus ? ` → ${nextStatus}` : ""}${adminNote ? ` (Note: ${adminNote})` : ""}`,
      nextStatus === "Completed" || nextStatus === "completed" ? "success" : "info"
    );

    return NextResponse.json({ status: true, message: "Order updated successfully.", updatedAt: ServerValue.TIMESTAMP });
  } catch (err) {
    console.error("[ADMIN_ORDERS_PATCH] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to update order." }, { status: 500 });
  }
}
