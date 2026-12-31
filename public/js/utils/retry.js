// public/js/utils/retry.js
// Rate limits and short outages are worth another try. Anything else is not.

// The wordings come from Node, OkHttp, reqwest and browsers.
const RETRYABLE = new RegExp([
  "\\b429\\b", "\\b50[234]\\b", "too many requests", "rate limit", "request/second",
  "time[d ]*out", "econnreset", "connection reset", "failed to connect", "error sending request",
  "fetch failed", "failed to fetch", "terminated", "stream read failed", "unexpected end of stream", "incomplete download",
].join("|"), "i");

export function isRetryableError(err) {
  return RETRYABLE.test(`${err?.message || err || ""} ${err?.status || ""} ${err?.statusCode || ""}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Repeats `fn` after a temporary error, as long as it started less than `within` ms ago. */
export async function withRetry(fn, { attempts = 3, baseDelay = 1100, within = 20_000, label = "request" } = {}) {
  const started = Date.now();
  for (let i = 1; ; i++) {
    try {
      return await fn(i);
    } catch (err) {
      if (i >= attempts || err?.final || !isRetryableError(err) || Date.now() - started > within) throw err;
      const wait = baseDelay * i + Math.floor(Math.random() * 400);
      console.warn(`[Skyc Retry] ${label} failed (${err?.message || err}); retrying in ${wait}ms`);
      await sleep(wait);
    }
  }
}
