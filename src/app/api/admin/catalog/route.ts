import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { requireAdmin, writeAuditLog } from "@/lib/admin-auth";

function safeKey(raw: string) {
  return raw.replace(/^\/+/, "").replace(/[.#$\[\]\/]/g, "-").trim();
}

// Creating new catalog pages/products is disabled (Edit-only pricing mode)
export async function POST(request: NextRequest) {
  const { error } = await requireAdmin(request, "products.write");
  if (error) return error;
  return NextResponse.json(
    {
      status: false,
      message: "Adding new products or pages is disabled. Only existing package prices can be edited.",
    },
    { status: 403 }
  );
}

// Deleting existing catalog pages/products is disabled
export async function DELETE(request: NextRequest) {
  const { error } = await requireAdmin(request, "products.write");
  if (error) return error;
  return NextResponse.json(
    {
      status: false,
      message: "Deleting products or pages is disabled.",
    },
    { status: 403 }
  );
}

export async function PATCH(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "products.write");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const type = String(body?.type || "");
    const key = safeKey(String(body?.key || ""));
    const updates = body?.updates || {};

    if (!key) {
      return NextResponse.json({ status: false, message: "Missing key." }, { status: 400 });
    }

    const db = getAdminDb();
    const pathMap: Record<string, string> = {
      topup: `products/${key}`,
      offer: `offers/${key}`,
      ff: `freeFireCards/${key}`,
    };
    const path = pathMap[type];
    if (!path) {
      return NextResponse.json({ status: false, message: "Invalid catalog type." }, { status: 400 });
    }

    const snap = await db.ref(path).get();
    if (!snap.exists()) {
      return NextResponse.json(
        { status: false, message: "Item not found. Creating new items is disabled." },
        { status: 404 }
      );
    }

    const existing = snap.val() || {};
    const sanitizedUpdates: Record<string, any> = {
      updatedAt: ServerValue.TIMESTAMP,
    };

    if (typeof updates.active === "boolean") {
      sanitizedUpdates.active = updates.active;
    }

    // For topup products, only allow updating prices of EXISTING rechargeOptions (no adding/removing options)
    if (type === "topup" && Array.isArray(updates.rechargeOptions)) {
      const existingOpts = Array.isArray(existing.rechargeOptions) ? existing.rechargeOptions : [];
      const incomingById = new Map<string, any>(
        updates.rechargeOptions.map((o: any) => [String(o?.id || ""), o])
      );
      sanitizedUpdates.rechargeOptions = existingOpts.map((orig: any) => {
        const next = incomingById.get(String(orig.id));
        if (!next || next.price === undefined) return orig;
        return { ...orig, price: String(next.price).trim() };
      });
    }

    await db.ref(path).update(sanitizedUpdates);

    await writeAuditLog(admin.name, admin.email, "CATALOG_PRICE_UPDATED", `Updated ${path}`, "info");
    return NextResponse.json({ status: true });
  } catch (err) {
    console.error("[ADMIN_CATALOG_PATCH] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to update catalog item." }, { status: 500 });
  }
}
