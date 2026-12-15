import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb, ServerValue } from "./firebase-admin";

export type AdminRole =
  | "Super Admin"
  | "Admin"
  | "Order Manager"
  | "Product Manager"
  | "Finance Manager"
  | "Support Staff";

export type Permission =
  | "dashboard.view"
  | "orders.read"
  | "orders.write"
  | "products.read"
  | "products.write"
  | "customers.read"
  | "customers.write"
  | "staff.manage"
  | "settings.manage"
  | "api.manage"
  | "logs.read";

export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  "Super Admin": [
    "dashboard.view",
    "orders.read",
    "orders.write",
    "products.read",
    "products.write",
    "customers.read",
    "customers.write",
    "staff.manage",
    "settings.manage",
    "api.manage",
    "logs.read",
  ],
  Admin: [
    "dashboard.view",
    "orders.read",
    "orders.write",
    "products.read",
    "products.write",
    "customers.read",
    "customers.write",
    "settings.manage",
    "logs.read",
  ],
  "Order Manager": ["dashboard.view", "orders.read", "orders.write", "customers.read"],
  "Product Manager": ["dashboard.view", "products.read", "products.write"],
  "Finance Manager": ["dashboard.view", "orders.read", "customers.read", "settings.manage", "logs.read"],
  "Support Staff": ["dashboard.view", "orders.read", "customers.read", "logs.read"],
};

export interface VerifiedAdmin {
  uid: string;
  email: string;
  name: string;
  role: AdminRole;
  permissions: Permission[];
}

export async function verifyAdminRequest(
  request: NextRequest,
  requiredPermission?: Permission
): Promise<{ ok: true; admin: VerifiedAdmin } | { ok: false; status: number; message: string }> {
  try {
    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

    if (!token) {
      return { ok: false, status: 401, message: "Missing authorization token." };
    }

    const decoded = await getAdminAuth().verifyIdToken(token);
    const email = (decoded.email || "").toLowerCase();
    const db = getAdminDb();

    // Read /admins and match by email in memory (avoids RTDB .indexOn requirement)
    const adminsSnap = await db.ref("admins").get();

    let role: AdminRole = "Super Admin";
    let permissions: Permission[] = ROLE_PERMISSIONS["Super Admin"];
    let name = decoded.name || email.split("@")[0] || "Admin";

    if (adminsSnap.exists()) {
      const val = adminsSnap.val() as Record<string, any>;
      const entries = Object.values(val);
      const staffData = entries.find(
        (s) => String(s?.email || "").toLowerCase() === email
      );

      if (!staffData) {
        return { ok: false, status: 403, message: "User is not an authorized administrator." };
      }
      if (staffData.status === "Inactive" || staffData.status === "Disabled") {
        return { ok: false, status: 403, message: "Admin account is deactivated." };
      }
      role = (staffData.role as AdminRole) || "Admin";
      permissions =
        Array.isArray(staffData.permissions) && staffData.permissions.length > 0
          ? (staffData.permissions as Permission[])
          : ROLE_PERMISSIONS[role] || [];
      name = staffData.name || name;
    }

    if (requiredPermission && !permissions.includes(requiredPermission)) {
      return {
        ok: false,
        status: 403,
        message: `Insufficient permissions: requires ${requiredPermission}.`,
      };
    }

    return {
      ok: true,
      admin: { uid: decoded.uid, email, name, role, permissions },
    };
  } catch (err: any) {
    const msg = err?.message || String(err || "");
    console.error("[ADMIN_AUTH] Verification failed:", msg);
    if (msg.includes("Firebase Admin credentials are not configured")) {
      return {
        ok: false,
        status: 503,
        message:
          "Firebase Admin SDK is not configured on the server. Add FIREBASE_SERVICE_ACCOUNT_KEY to .env.local and restart the server.",
      };
    }
    return { ok: false, status: 401, message: "Invalid or expired admin session." };
  }
}

export async function requireAdmin(
  request: NextRequest,
  requiredPermission?: Permission
): Promise<{ admin: VerifiedAdmin | null; error: NextResponse | null }> {
  const res = await verifyAdminRequest(request, requiredPermission);
  if (res.ok === false && "status" in res) {
    return {
      admin: null,
      error: NextResponse.json({ status: false, message: res.message }, { status: res.status }),
    };
  }
  return { admin: (res as { ok: true; admin: VerifiedAdmin }).admin, error: null };
}

export async function writeAuditLog(
  adminName: string,
  adminEmail: string,
  action: string,
  details: string,
  severity: "info" | "success" | "warning" | "error" = "info"
) {
  try {
    const db = getAdminDb();
    await db.ref("activityLogs").push({
      adminName,
      adminEmail,
      action,
      title: action,
      details,
      desc: details,
      type: severity,
      timestamp: ServerValue.TIMESTAMP,
    });
  } catch (err) {
    console.error("[AUDIT_LOG] Failed to write audit log:", err);
  }
}
