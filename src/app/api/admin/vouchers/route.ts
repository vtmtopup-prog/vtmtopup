import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { requireAdmin, writeAuditLog } from "@/lib/admin-auth";

function maskVoucherCode(code: string): string {
  const s = (code || "").trim();
  if (s.length <= 6) return "••••••";
  return `${s.slice(0, 4)}••••${s.slice(-3)}`;
}

export async function GET(request: NextRequest) {
  const { error } = await requireAdmin(request, "products.read");
  if (error) return error;

  try {
    const db = getAdminDb();
    const snap = await db.ref("vouchers").limitToLast(300).get();
    const val = snap.exists() ? (snap.val() as Record<string, any>) : {};
    const vouchers = Object.entries(val)
      .map(([id, data]) => ({
        id,
        maskedCode: maskVoucherCode(data.code || ""),
        denomination: data.denomination || "",
        status: data.status || "Available",
        orderId: data.orderId || "",
        soldTo: data.soldTo || "",
        createdAt: data.createdAt || null,
      }))
      .reverse();
    return NextResponse.json({ status: true, vouchers });
  } catch (err) {
    console.error("[ADMIN_VOUCHERS_GET] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to load vouchers." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "products.write");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const items = Array.isArray(body?.vouchers) ? body.vouchers : [];

    if (items.length === 0) {
      return NextResponse.json({ status: false, message: "No vouchers provided." }, { status: 400 });
    }

    const db = getAdminDb();
    const updates: Record<string, any> = {};
    let added = 0;

    for (const item of items) {
      const code = item?.code?.toString().trim();
      const pin = item?.pin?.toString().trim() || "";
      const denomination = item?.denomination?.toString().trim() || "Standard";
      const status = item?.status?.toString().trim() || "Available";
      if (!code) continue;

      const key = db.ref("vouchers").push().key;
      if (!key) continue;
      updates[`vouchers/${key}`] = {
        code,
        pin,
        denomination,
        status,
        orderId: "",
        createdAt: ServerValue.TIMESTAMP,
        updatedAt: ServerValue.TIMESTAMP,
      };
      added += 1;
    }

    if (added === 0) {
      return NextResponse.json({ status: false, message: "No valid voucher codes found." }, { status: 400 });
    }

    await db.ref().update(updates);
    await writeAuditLog(admin.name, admin.email, "VOUCHERS_IMPORTED", `Added ${added} UniPin voucher(s)`, "success");
    return NextResponse.json({ status: true, added });
  } catch (err) {
    console.error("[ADMIN_VOUCHERS_POST] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to add vouchers." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "products.write");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const id = body?.id?.toString().trim();
    const status = body?.status?.toString().trim();
    const orderId = body?.orderId?.toString().trim();

    if (!id || !status) {
      return NextResponse.json({ status: false, message: "id and status are required." }, { status: 400 });
    }

    const db = getAdminDb();
    const voucherRef = db.ref(`vouchers/${id}`);
    let conflict = false;

    const tx = await voucherRef.transaction((current) => {
      if (current === null) return { _probe: true };
      if (current._probe) return;
      if ((status === "Sold" || status === "Used") && current.status === "Sold") {
        conflict = true;
        return;
      }
      return {
        ...current,
        status,
        ...(orderId !== undefined ? { orderId } : {}),
        updatedAt: Date.now(),
      };
    });

    if (conflict) {
      return NextResponse.json({ status: false, message: "Voucher already sold." }, { status: 409 });
    }
    if (!tx.committed || tx.snapshot.val() === null) {
      return NextResponse.json({ status: false, message: "Voucher not found." }, { status: 404 });
    }

    await writeAuditLog(admin.name, admin.email, "VOUCHER_UPDATED", `Voucher ${id} status set to ${status}`, "info");
    return NextResponse.json({ status: true });
  } catch (err) {
    console.error("[ADMIN_VOUCHERS_PATCH] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to update voucher." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "products.write");
  if (error || !admin) return error!;

  try {
    const id = request.nextUrl.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ status: false, message: "Voucher id required." }, { status: 400 });
    }

    const db = getAdminDb();
    await db.ref(`vouchers/${id}`).remove();
    await writeAuditLog(admin.name, admin.email, "VOUCHER_DELETED", `Deleted voucher ${id}`, "warning");
    return NextResponse.json({ status: true });
  } catch (err) {
    console.error("[ADMIN_VOUCHERS_DELETE] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to delete voucher." }, { status: 500 });
  }
}
