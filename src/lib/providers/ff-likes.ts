import { getProviderSettings, logProviderEvent } from "./logger";

const DEFAULT_LIKES_ENDPOINT = "https://api.teamnano.top/api/ff-likes";

export interface LikesDispatchResult {
  ok: boolean;
  mode: "instant" | "async";
  deliveryStatus: "Completed" | "Processing" | "Failed";
  likesGiven?: number;
  likesBefore?: number;
  likesAfter?: number;
  playerNickname?: string;
  message: string;
  providerResponse: any;
}

export async function dispatchFreeFireLikes(params: {
  orderId: string;
  uid: string;
  likeAmount: number;
  callbackUrl: string;
}): Promise<LikesDispatchResult> {
  const { orderId, uid, likeAmount, callbackUrl } = params;

  if (!likeAmount || likeAmount < 100 || likeAmount % 100 !== 0) {
    return {
      ok: false,
      mode: likeAmount >= 300 ? "async" : "instant",
      deliveryStatus: "Failed",
      message: "Invalid like amount. Only multiples of 100 are supported.",
      providerResponse: null,
    };
  }

  let apiKey = process.env.TEAMNANO_API_KEY?.trim() || process.env.FF_API_KEY?.trim() || "";
  let endpoint = DEFAULT_LIKES_ENDPOINT;

  try {
    const cfg = await getProviderSettings("ffLikes");
    if (cfg?.apiKey) apiKey = String(cfg.apiKey).trim();
    if (cfg?.endpoint) endpoint = String(cfg.endpoint).trim();
  } catch {}

  if (!apiKey) {
    return {
      ok: false,
      mode: likeAmount >= 300 ? "async" : "instant",
      deliveryStatus: "Failed",
      message: "Free Fire Likes API key is not configured.",
      providerResponse: null,
    };
  }

  const isLargeMission = likeAmount >= 300;
  const targetUrl = new URL(endpoint);
  targetUrl.searchParams.set("api", apiKey);
  targetUrl.searchParams.set("uid", uid);
  targetUrl.searchParams.set("like", String(likeAmount));

  if (isLargeMission) {
    targetUrl.searchParams.set("orderid", orderId);
    targetUrl.searchParams.set("callback_url", callbackUrl);
  }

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
      data = { raw: text };
    }

    const accepted =
      response.ok &&
      (data?.status === "success" || data?.status === true || data?.success === true);

    await logProviderEvent({
      provider: "ff-likes",
      orderId,
      mode: isLargeMission ? "async" : "instant",
      requestSummary: { uid, likeAmount, hasCallback: isLargeMission },
      responseBody: data,
      statusCode: response.status,
      ok: accepted,
      errorDetail: accepted ? "" : data?.message || "Likes API rejected request",
    });

    if (!accepted) {
      return {
        ok: false,
        mode: isLargeMission ? "async" : "instant",
        deliveryStatus: "Failed",
        message: data?.message || "Likes delivery failed.",
        providerResponse: data,
      };
    }

    // Large missions (300+) MUST stay Processing until webhook confirms
    if (isLargeMission) {
      return {
        ok: true,
        mode: "async",
        deliveryStatus: "Processing",
        message: data?.message || "Like mission accepted; awaiting webhook completion.",
        providerResponse: data,
      };
    }

    return {
      ok: true,
      mode: "instant",
      deliveryStatus: "Completed",
      likesGiven: Number(data?.LikesGivenByAPI ?? likeAmount),
      likesBefore: Number(data?.LikesbeforeCommand ?? 0),
      likesAfter: Number(data?.LikesafterCommand ?? 0),
      playerNickname: data?.PlayerNickname || "",
      message: "Instant likes delivered.",
      providerResponse: data,
    };
  } catch (err: any) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      ok: false,
      mode: isLargeMission ? "async" : "instant",
      deliveryStatus: isTimeout ? "Processing" : "Failed",
      message: isTimeout
        ? "Provider request timed out (marked Under Review — do not auto-retry)."
        : err?.message || "Failed to connect to Likes API.",
      providerResponse: null,
    };
  }
}
