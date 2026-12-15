import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { requireAdmin, writeAuditLog, ROLE_PERMISSIONS, type AdminRole } from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  const { error } = await requireAdmin(request, "staff.manage");
  if (error) return error;

  try {
    const db = getAdminDb();
    const snap = await db.ref("admins").get();
    const val = snap.exists() ? (snap.val() as Record<string, any>) : {};
    const staff = Object.entries(val).map(([id, data]) => ({ id, ...data }));
    return NextResponse.json({ status: true, staff });
  } catch (err) {
    console.error("[ADMIN_STAFF_GET] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to load staff." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "staff.manage");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const name = body?.name?.toString().trim();
    const email = body?.email?.toString().trim().toLowerCase();
    const role = (body?.role?.toString().trim() || "Support Staff") as AdminRole;
    const permissions = Array.isArray(body?.permissions)
      ? body.permissions
      : ROLE_PERMISSIONS[role] || [];

    if (!name || !email) {
      return NextResponse.json({ status: false, message: "Name and email are required." }, { status: 400 });
    }

    const db = getAdminDb();
    const newRef = db.ref("admins").push();
    await newRef.set({
      name,
      email,
      role,
      permissions,
      status: "Active",
      createdAt: ServerValue.TIMESTAMP,
      updatedAt: ServerValue.TIMESTAMP,
    });

    await writeAuditLog(admin.name, admin.email, "STAFF_CREATED", `Added ${email} as ${role}`, "success");
    return NextResponse.json({ status: true, id: newRef.key });
  } catch (err) {
    console.error("[ADMIN_STAFF_POST] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to create staff member." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "staff.manage");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const id = body?.id?.toString().trim();
    if (!id) {
      return NextResponse.json({ status: false, message: "Staff ID is required." }, { status: 400 });
    }

    const updates: Record<string, any> = { updatedAt: ServerValue.TIMESTAMP };
    if (body.name !== undefined) updates.name = body.name.toString().trim();
    if (body.role !== undefined) updates.role = body.role.toString().trim();
    if (Array.isArray(body.permissions)) updates.permissions = body.permissions;
    if (body.status !== undefined) updates.status = body.status.toString().trim();

    const db = getAdminDb();
    await db.ref(`admins/${id}`).update(updates);

    await writeAuditLog(
      admin.name,
      admin.email,
      "STAFF_UPDATED",
      `Updated staff ${id} (${Object.keys(updates).filter((k) => k !== "updatedAt").join(", ")})`,
      "info"
    );

    return NextResponse.json({ status: true });
  } catch (err) {
    console.error("[ADMIN_STAFF_PATCH] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to update staff." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "staff.manage");
  if (error || !admin) return error!;

  try {
    const id = request.nextUrl.searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ status: false, message: "Staff ID is required." }, { status: 400 });
    }

    const db = getAdminDb();
    await db.ref(`admins/${id}`).remove();
    await writeAuditLog(admin.name, admin.email, "STAFF_DELETED", `Removed staff member ${id}`, "warning");
    return NextResponse.json({ status: true });
  } catch (err) {
    console.error("[ADMIN_STAFF_DELETE] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to remove staff." }, { status: 500 });
  }
}
