import { getProviderSettings, logProviderEvent } from "./logger";

const DEFAULT_FF_INFO_ENDPOINT = "https://api.teamnano.top/api/ff-info";

export interface FfInfoResult {
  status: boolean;
  username?: string;
  developer?: string;
  message?: string;
  httpStatus: number;
}

export async function verifyFreeFireUid(uid: string): Promise<FfInfoResult> {
  const cleaned = (uid || "").trim();
  if (!/^\d{5,16}$/.test(cleaned)) {
    return {
      status: false,
      message: "Invalid UID format. Please provide a 5–16 digit numeric UID.",
      httpStatus: 400,
    };
  }

  let apiKey = process.env.FF_API_KEY?.trim() || process.env.TEAMNANO_API_KEY?.trim() || "";
  let endpoint = DEFAULT_FF_INFO_ENDPOINT;

  try {
    const cfg = await getProviderSettings("ffInfo");
    if (cfg?.enabled === false) {
      return {
        status: false,
        message: "Free Fire ID Info API is currently disabled in Admin API Settings.",
        httpStatus: 503,
      };
    }
    if (cfg?.apiKey) apiKey = String(cfg.apiKey).trim();
    if (cfg?.endpoint) endpoint = String(cfg.endpoint).trim();
  } catch {
    // Fallback to env vars if RTDB Admin SDK is not yet configured
  }

  if (!apiKey) {
    return {
      status: false,
      message: "Free Fire ID Info API key is not configured on the server.",
      httpStatus: 500,
    };
  }

  const targetUrl = new URL(endpoint);
  targetUrl.searchParams.set("api", apiKey);
  targetUrl.searchParams.set("uid", cleaned);

  try {
    const response = await fetch(targetUrl.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    const text = await response.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }

    if (!data || typeof data !== "object") {
      await logProviderEvent({
        provider: "ff-info",
        requestSummary: { uid: cleaned, endpoint },
        responseBody: { raw: text.slice(0, 300) },
        statusCode: response.status,
        ok: false,
        errorDetail: "Invalid JSON response from provider",
      });
      return {
        status: false,
        message: "Invalid response received from Free Fire ID Info provider.",
        httpStatus: 502,
      };
    }

    const username = data?.data?.username || data?.username || data?.nickname || "";
    const ok = Boolean(data?.status === true && username);

    await logProviderEvent({
      provider: "ff-info",
      requestSummary: { uid: cleaned, endpoint },
      responseBody: data || { raw: text.slice(0, 300) },
      statusCode: response.status,
      ok,
      errorDetail: ok ? "" : data?.message || "Invalid UID or API Key Limit Reached",
    });

    if (ok) {
      return {
        status: true,
        username,
        developer: data?.data?.developer || "",
        httpStatus: 200,
      };
    }

    return {
      status: false,
      message: data?.message || "Invalid UID or API Key Limit Reached",
      httpStatus: response.status >= 400 && response.status < 600 ? response.status : 400,
    };
  } catch (err: any) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      status: false,
      message: isTimeout
        ? "Free Fire ID Info API timed out. Please try again."
        : "Failed to connect to Free Fire ID Info API.",
      httpStatus: isTimeout ? 504 : 502,
    };
  }
}
