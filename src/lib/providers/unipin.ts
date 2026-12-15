import { getProviderSettings, logProviderEvent } from "./logger";

const UNIPIN_ASYNC_URL = "https://api.teamnano.top/api/topup";
const UNIPIN_INSTANT_URL = "https://api.teamnano.top/api/topup-instant";

export function evaluateUnipinBatch(content: any): {
  deliveryStatus: "Completed" | "Partial" | "Failed";
  results: Array<{ uc: string; ok: boolean; detail: string }>;
} {
  const batch = Array.isArray(content?.batch) ? content.batch : [];
  const results = batch.map((b: any) => ({
    uc: String(b?.uc || ""),
    ok: Boolean(b?.ok),
    detail: String(b?.detail || ""),
  }));
  const okCount = results.filter((r) => r.ok).length;
  const failCount = results.length - okCount;

  if (results.length === 0) return { deliveryStatus: "Failed", results };
  if (failCount === 0) return { deliveryStatus: "Completed", results };
  if (okCount > 0) return { deliveryStatus: "Partial", results };
  return { deliveryStatus: "Failed", results };
}

export async function dispatchUnipinRedeem(params: {
  orderId: string;
  playerId: string;
  codes: string[];
  webhookUrl: string;
}) {
  const cfg = await getProviderSettings("unipin").catch(() => ({}));
  const apiKey = (cfg?.apiKey || process.env.UNIPIN_API_KEY || process.env.TEAMNANO_API_KEY || "").trim();
  const mode: "async" | "instant" = cfg?.mode === "async" ? "async" : "instant";

  if (!apiKey) {
    return {
      ok: false,
      deliveryStatus: "Failed" as const,
      message: "UniPin Auto Redeem API key is not configured.",
      providerResponse: null,
      batchResults: [],
    };
  }

  const endpoint =
    mode === "async"
      ? (cfg?.asyncEndpoint || UNIPIN_ASYNC_URL).trim()
      : (cfg?.instantEndpoint || UNIPIN_INSTANT_URL).trim();

  // Instant mode docs do NOT include `url`; Async mode includes `url`
  const payload: Record<string, any> = {
    api_key: apiKey,
    orderid: params.orderId,
    playerid: params.playerId,
    code: params.codes.join(","),
  };
  if (mode === "async") {
    const rawWebhook = String(cfg?.webhookUrl || "").trim();
    const validWebhook =
      rawWebhook.startsWith("http") && !rawWebhook.includes("api.teamnano.top")
        ? rawWebhook
        : params.webhookUrl;
    payload.url = validWebhook;
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });

    const text = await response.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }

    await logProviderEvent({
      provider: "unipin",
      orderId: params.orderId,
      mode,
      requestSummary: { endpoint, playerId: params.playerId, codeCount: params.codes.length },
      responseBody: data,
      statusCode: response.status,
      ok: response.ok && data?.status !== "failed",
    });

    if (mode === "async" && data?.status === "processing") {
      return {
        ok: true,
        deliveryStatus: "Processing" as const,
        message: data?.message || "UniPin redemption accepted. Waiting for callback.",
        providerResponse: data,
        batchResults: [],
      };
    }

    const batchEval = evaluateUnipinBatch(data?.content);
    const deliveryStatus =
      data?.status === "partial" ? "Partial" : batchEval.deliveryStatus;

    return {
      ok: deliveryStatus === "Completed" || deliveryStatus === "Partial",
      deliveryStatus,
      message:
        deliveryStatus === "Completed"
          ? "All UniPin vouchers redeemed successfully."
          : deliveryStatus === "Partial"
          ? "Partial redemption: some voucher codes failed."
          : data?.message || "UniPin redemption failed.",
      nickname: data?.nickname || "",
      providerResponse: data,
      batchResults: batchEval.results,
    };
  } catch (err: any) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      ok: false,
      deliveryStatus: isTimeout ? ("Processing" as const) : ("Failed" as const),
      message: isTimeout
        ? "UniPin API timed out — marked Under Review (do not auto-retry)."
        : err?.message || "Failed to connect to UniPin API.",
      providerResponse: null,
      batchResults: [],
    };
  }
}
