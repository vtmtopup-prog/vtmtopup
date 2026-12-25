import { getProviderSettings, logProviderEvent } from "./logger";

export const SHELL_ERROR_MAP: Record<string, string> = {
  "insufficient garena shells": "Insufficient Garena shells in provider account.",
  "wrong otp": "Wrong OTP / authenticator code.",
  "uid is invalid": "Player UID is invalid.",
  "inaccurate region": "Inaccurate player region for selected backend.",
  "uid region mismatch": "Player UID region does not match backend (BD/SG).",
  "level up pass not eligible": "Account is not eligible for Level Up Pass.",
};

export function normalizeShellError(detail: string): string {
  const lower = (detail || "").toLowerCase();
  for (const [k, msg] of Object.entries(SHELL_ERROR_MAP)) {
    if (lower.includes(k)) return msg;
  }
  return detail || "Shell top-up failed.";
}

export function evaluateShellBatch(content: any): {
  deliveryStatus: "Completed" | "Partial" | "Failed";
  succeeded: number;
  failed: number;
  details: string[];
} {
  const batch = Array.isArray(content?.batch) ? content.batch : [];
  if (batch.length === 0) {
    return { deliveryStatus: "Completed", succeeded: 1, failed: 0, details: [] };
  }
  let succeeded = 0;
  let failed = 0;
  const details: string[] = [];
  for (const item of batch) {
    if (item?.ok === true) succeeded += 1;
    else {
      failed += 1;
      details.push(`${item?.package || "item"}: ${item?.detail || "Failed"}`);
    }
  }
  if (failed === 0) return { deliveryStatus: "Completed", succeeded, failed, details };
  if (succeeded > 0) return { deliveryStatus: "Partial", succeeded, failed, details };
  return { deliveryStatus: "Failed", succeeded, failed, details };
}

export async function dispatchShellTopup(params: {
  orderId: string;
  playerId: string;
  code: "shell" | "sgshell" | string;
  packageCode: string;
  qty?: number;
  autocodeUrl: string;
}) {
  // Read Shell credentials exclusively from server-side environment variables (locked from Admin UI)
  const rawBase = (process.env.SHELL_API_BASE_URL || "https://api.teamnano.top/api/topup").trim().replace(/\/$/, "");
  const apiKey = (process.env.SHELL_API_KEY || process.env.TEAMNANO_API_KEY || process.env.FF_API_KEY || "").trim();
  const username = (process.env.GARENA_USERNAME || "").trim();
  const password = (process.env.GARENA_PASSWORD || "").trim();
  const mode: "async" | "instant" =
    process.env.SHELL_API_MODE === "instant" ? "instant" : "async";

  if (!rawBase) {
    return {
      ok: false,
      deliveryStatus: "Failed" as const,
      message: "Shell API Base URL is not configured on the server.",
      providerResponse: null,
    };
  }
  if (!apiKey || !username || !password) {
    return {
      ok: false,
      deliveryStatus: "Failed" as const,
      message: "Shell API credentials (API Key / Garena Username / Password) are missing.",
      providerResponse: null,
    };
  }

  const rootUrl = rawBase.replace(/\/api\/(topup-instant|topup)$/i, "");
  const endpoint = `${rootUrl}${mode === "async" ? "/api/topup" : "/api/topup-instant"}`;
  const payload = {
    api_key: apiKey,
    orderid: params.orderId,
    playerid: params.playerId,
    code: params.code,
    package: params.packageCode,
    qty: Number(params.qty || 1),
    username,
    password,
    autocode: params.autocodeUrl,
  };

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
      provider: "shell",
      orderId: params.orderId,
      mode,
      requestSummary: { endpoint, code: params.code, package: params.packageCode, qty: payload.qty },
      responseBody: data,
      statusCode: response.status,
      ok: response.ok && data?.status !== "failed",
      errorDetail: data?.status === "failed" ? JSON.stringify(data?.content || data?.message) : "",
    });

    if (response.ok && data?.status === "processing") {
      return {
        ok: true,
        deliveryStatus: "Processing" as const,
        message: "Shell order accepted for async processing.",
        providerResponse: data,
      };
    }

    const batchEval = evaluateShellBatch(data?.content);
    const isOk = response.ok && (data?.status === "success" || data?.status === true) && batchEval.deliveryStatus !== "Failed";

    return {
      ok: isOk,
      deliveryStatus: isOk ? batchEval.deliveryStatus : ("Failed" as const),
      message: isOk
        ? `Delivered (${batchEval.succeeded} succeeded, ${batchEval.failed} failed)`
        : normalizeShellError(batchEval.details[0] || data?.message || "Shell top-up failed"),
      nickname: data?.nickname || "",
      providerResponse: data,
    };
  } catch (err: any) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      ok: false,
      deliveryStatus: isTimeout ? ("Processing" as const) : ("Failed" as const),
      message: isTimeout
        ? "Shell API timed out — order marked Under Review (do not auto-retry)."
        : err?.message || "Failed to connect to Shell API.",
      providerResponse: null,
    };
  }
}
