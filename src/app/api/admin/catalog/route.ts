import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { requireAdmin, writeAuditLog } from "@/lib/admin-auth";

function safeKey(raw: string) {
  return raw.replace(/^\/+/, "").replace(/[.#$\[\]\/]/g, "-").trim();
}

export async function POST(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "products.write");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const type = String(body?.type || "");
    const data = body?.data || {};
    const db = getAdminDb();

    if (type === "topup") {
      const slug = safeKey(String(data.slug || ""));
      if (!slug || !data.name) {
        return NextResponse.json({ status: false, message: "Name and slug are required." }, { status: 400 });
      }
      await db.ref(`products/${slug}`).set({
        name: data.name,
        slug,
        image: data.image || "",
        category: data.category || "Game / Top up",
        active: data.active !== false,
        rechargeOptions: Array.isArray(data.rechargeOptions) ? data.rechargeOptions : [],
        updatedAt: ServerValue.TIMESTAMP,
      });
      await writeAuditLog(admin.name, admin.email, "PRODUCT_SAVED", `Saved product ${data.name} (${slug})`, "success");
      return NextResponse.json({ status: true, key: slug });
    }

    if (type === "offer") {
      const id = safeKey(String(data.id || `so-${Date.now()}`));
      await db.ref(`offers/${id}`).set({
        id,
        name: data.name || "",
        slug: safeKey(String(data.slug || "")),
        image: data.image || "",
        category: "special-offers",
        active: data.active !== false,
        updatedAt: ServerValue.TIMESTAMP,
      });
      await writeAuditLog(admin.name, admin.email, "OFFER_SAVED", `Saved offer ${data.name}`, "success");
      return NextResponse.json({ status: true, key: id });
    }

    if (type === "ff") {
      const id = safeKey(String(data.id || `ff-${Date.now()}`));
      await db.ref(`freeFireCards/${id}`).set({
        id,
        name: data.name || "",
        slug: safeKey(String(data.slug || "")),
        image: data.image || "",
        category: "free-fire",
        active: data.active !== false,
        updatedAt: ServerValue.TIMESTAMP,
      });
      await writeAuditLog(admin.name, admin.email, "FF_CARD_SAVED", `Saved FF card ${data.name}`, "success");
      return NextResponse.json({ status: true, key: id });
    }

    return NextResponse.json({ status: false, message: "Invalid catalog type." }, { status: 400 });
  } catch (err) {
    console.error("[ADMIN_CATALOG_POST] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to save catalog item." }, { status: 500 });
  }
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

    await db.ref(path).update({
      ...updates,
      updatedAt: ServerValue.TIMESTAMP,
    });

    await writeAuditLog(admin.name, admin.email, "CATALOG_UPDATED", `Updated ${path}`, "info");
    return NextResponse.json({ status: true });
  } catch (err) {
    console.error("[ADMIN_CATALOG_PATCH] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to update catalog item." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "products.write");
  if (error || !admin) return error!;

  try {
    const type = request.nextUrl.searchParams.get("type") || "";
    const key = safeKey(request.nextUrl.searchParams.get("key") || "");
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

    await db.ref(path).remove();
    await writeAuditLog(admin.name, admin.email, "CATALOG_DELETED", `Deleted ${path}`, "warning");
    return NextResponse.json({ status: true });
  } catch (err) {
    console.error("[ADMIN_CATALOG_DELETE] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to delete catalog item." }, { status: 500 });
  }
}
