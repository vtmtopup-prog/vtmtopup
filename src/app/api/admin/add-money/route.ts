import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { requireAdmin, writeAuditLog } from "@/lib/admin-auth";
import { creditWalletAtomic } from "@/lib/wallet";

export async function POST(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "orders.write");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const action = String(body?.action || "approve");
    const requestId = String(body?.requestId || "").trim();
    const userId = String(body?.userId || "").trim();
    const userEmail = String(body?.userEmail || "").trim().toLowerCase();
    const userName = String(body?.userName || "Customer").trim();
    const amount = Number(body?.amount || 0);
    const reason = String(body?.reason || "Invalid TrxID").trim();

    if (!requestId) {
      return NextResponse.json({ status: false, message: "requestId is required." }, { status: 400 });
    }

    const db = getAdminDb();
    const reqRef = db.ref(`addMoneyRequests/${requestId}`);

    if (action === "reject") {
      await reqRef.update({
        status: "Rejected",
        reason,
        updatedAt: ServerValue.TIMESTAMP,
      });
      await writeAuditLog(admin.name, admin.email, "ADD_MONEY_REJECT", `Rejected ${requestId}: ${reason}`, "warning");
      return NextResponse.json({ status: true });
    }

    if (!amount || amount <= 0) {
      return NextResponse.json({ status: false, message: "Valid amount is required." }, { status: 400 });
    }

    // Prevent double-approval
    const existingSnap = await reqRef.get();
    if (existingSnap.exists() && existingSnap.val()?.status === "Approved") {
      return NextResponse.json({ status: false, message: "Request already approved." }, { status: 409 });
    }

    await reqRef.update({
      status: "Approved",
      approvedBy: admin.email,
      updatedAt: ServerValue.TIMESTAMP,
    });

    // Credit user balance atomically & idempotently via wallet service
    let newBalance = 0;
    if (userId) {
      const creditRes = await creditWalletAtomic(userId, amount, `addmoney_${requestId}`, {
        type: "credit",
        requestId,
        userName,
        userEmail,
        note: `Add Money approved (${requestId})`,
      });
      newBalance = creditRes.newBalance;
    }

    await writeAuditLog(
      admin.name,
      admin.email,
      "ADD_MONEY_APPROVE",
      `Approved ৳${amount} for ${userName} (${userId || requestId})`,
      "success"
    );

    return NextResponse.json({ status: true, credited: amount, newBalance });
  } catch (err) {
    console.error("[ADMIN_ADD_MONEY_POST] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to process add-money request." }, { status: 500 });
  }
}
