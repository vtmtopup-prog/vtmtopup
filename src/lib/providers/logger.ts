import { getAdminDb, ServerValue } from "@/lib/firebase-admin";

export async function getProviderSettings(providerKey?: string) {
  const db = getAdminDb();
  const snap = await db.ref("apiSettings/providers").get();
  const all = snap.exists() ? (snap.val() as Record<string, any>) || {} : {};
  return providerKey ? all[providerKey] || {} : all;
}

export async function logProviderEvent(entry: {
  provider: string;
  orderId?: string;
  mode?: string;
  requestSummary: Record<string, any>;
  responseBody: any;
  statusCode?: number;
  ok: boolean;
  errorDetail?: string;
}) {
  try {
    const db = getAdminDb();
    await db.ref("providerLogs").push({
      provider: entry.provider,
      orderId: entry.orderId || "",
      mode: entry.mode || "instant",
      requestSummary: entry.requestSummary,
      responseBody: entry.responseBody ?? null,
      statusCode: entry.statusCode ?? null,
      ok: entry.ok,
      errorDetail: entry.errorDetail || "",
      createdAt: ServerValue.TIMESTAMP,
    });
  } catch (err) {
    console.error("[PROVIDER_LOG] Failed to write provider log:", err);
  }
}

export async function recordWebhookEvent(
  provider: string,
  orderId: string,
  payload: any
): Promise<{ duplicate: boolean }> {
  const db = getAdminDb();
  const safeOrderId = orderId.replace(/[.#$\[\]\/]/g, "_");
  const safeStatus = String(payload?.status || "cb").replace(/[.#$\[\]\/]/g, "_");
  const eventKey = `${provider}_${safeOrderId}_${safeStatus}`;
  const eventRef = db.ref(`webhookEvents/${eventKey}`);

  const result = await eventRef.transaction((current) => {
    if (current !== null) {
      return; // Abort transaction: already exists
    }
    return {
      provider,
      orderId,
      payload,
      receivedAt: Date.now(),
    };
  });

  return { duplicate: !result.committed };
}
