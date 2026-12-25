import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, ServerValue } from "@/lib/firebase-admin";
import { requireAdmin, writeAuditLog } from "@/lib/admin-auth";

function maskProvider(p: Record<string, any> = {}) {
  return {
    endpoint: p.endpoint || "",
    baseUrl: p.baseUrl || "",
    backend: p.backend || "shell",
    mode: p.mode || "instant",
    webhookUrl: p.webhookUrl || "",
    username: p.username || "",
    enabled: p.enabled !== false,
    hasApiKey: Boolean(p.apiKey),
    hasPassword: Boolean(p.password),
    hasApiSecret: Boolean(p.apiSecret),
  };
}

export async function GET(request: NextRequest) {
  const { error } = await requireAdmin(request, "settings.manage");
  if (error) return error;

  try {
    const db = getAdminDb();
    const [siteSnap, providersSnap, logsSnap] = await Promise.all([
      db.ref("siteSettings/config").get(),
      db.ref("apiSettings/providers").get(),
      db.ref("providerLogs").limitToLast(30).get(),
    ]);

    const rawProviders = providersSnap.exists() ? (providersSnap.val() as Record<string, any>) || {} : {};
    const providers = {
      ffInfo: maskProvider(rawProviders.ffInfo),
      ffLikes: maskProvider(rawProviders.ffLikes),
      unipin: maskProvider(rawProviders.unipin),
    };

    const logsVal = logsSnap.exists() ? (logsSnap.val() as Record<string, any>) : {};
    const providerLogs = Object.entries(logsVal)
      .map(([id, data]) => ({ id, ...data }))
      .reverse();

    return NextResponse.json({
      status: true,
      siteSettings: siteSnap.exists() ? siteSnap.val() : {},
      providers,
      providerLogs,
    });
  } catch (err) {
    console.error("[ADMIN_SETTINGS_GET] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to load settings." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { admin, error } = await requireAdmin(request, "settings.manage");
  if (error || !admin) return error!;

  try {
    const body = await request.json().catch(() => null);
    const section = body?.section?.toString().trim();
    const payload = body?.data;

    if (!section || !payload || typeof payload !== "object") {
      return NextResponse.json({ status: false, message: "Invalid settings payload." }, { status: 400 });
    }

    const db = getAdminDb();

    if (section === "provider") {
      const providerKey = String(body?.providerKey || "").trim();
      if (providerKey === "shell") {
        return NextResponse.json(
          { status: false, message: "Shell API settings are locked on the server." },
          { status: 403 }
        );
      }
      if (!["ffInfo", "ffLikes", "unipin"].includes(providerKey)) {
        return NextResponse.json({ status: false, message: "Invalid providerKey." }, { status: 400 });
      }

      const providerRef = db.ref(`apiSettings/providers/${providerKey}`);
      const existingSnap = await providerRef.get();
      const existing = existingSnap.exists() ? (existingSnap.val() as Record<string, any>) || {} : {};

      const updatedProvider: Record<string, any> = {
        ...existing,
        endpoint: payload.endpoint?.toString().trim() ?? existing.endpoint ?? "",
        baseUrl: payload.baseUrl?.toString().trim() ?? existing.baseUrl ?? "",
        backend: payload.backend?.toString().trim() ?? existing.backend ?? "shell",
        mode: payload.mode === "async" ? "async" : "instant",
        webhookUrl: payload.webhookUrl?.toString().trim() ?? existing.webhookUrl ?? "",
        username: payload.username?.toString().trim() ?? existing.username ?? "",
        enabled: payload.enabled !== false,
        updatedAt: new Date().toISOString(),
      };

      if (payload.apiKey && String(payload.apiKey).trim()) {
        updatedProvider.apiKey = String(payload.apiKey).trim();
      }
      if (payload.password && String(payload.password).trim()) {
        updatedProvider.password = String(payload.password).trim();
      }
      if (payload.apiSecret && String(payload.apiSecret).trim()) {
        updatedProvider.apiSecret = String(payload.apiSecret).trim();
      }

      await providerRef.update(updatedProvider);
      await writeAuditLog(
        admin.name,
        admin.email,
        "PROVIDER_SETTINGS_UPDATED",
        `Updated ${providerKey} API configuration`,
        "warning"
      );

      return NextResponse.json({ status: true, provider: maskProvider(updatedProvider) });
    }

    await db.ref("siteSettings/config").update({
      ...payload,
      updatedAt: ServerValue.TIMESTAMP,
    });

    await writeAuditLog(
      admin.name,
      admin.email,
      "SITE_SETTINGS_UPDATED",
      `Updated ${section} settings`,
      "info"
    );

    return NextResponse.json({ status: true });
  } catch (err) {
    console.error("[ADMIN_SETTINGS_PATCH] Error:", err);
    return NextResponse.json({ status: false, message: "Failed to save settings." }, { status: 500 });
  }
}
