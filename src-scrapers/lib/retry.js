// src-scrapers/lib/retry.js
// 429/5xx from the public extractor hosts is the normal failure mode, not an
// exception worth bubbling up on the first try.

const RETRYABLE = /(429|too many requests|rate limit|503|502|timed out|ECONNRESET|fetch failed)/i;

export function isRetryableError(err) {
  const text = `${err?.message || err || ""} ${err?.status || ""} ${err?.statusCode || ""}`;
  return RETRYABLE.test(text);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function withRetry(fn, { attempts = 3, baseDelay = 700, label = "request" } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn(i);
    } catch (err) {
      lastErr = err;
      if (i === attempts - 1 || !isRetryableError(err)) throw err;
      const wait = baseDelay * 2 ** i + Math.floor(Math.random() * 250);
      console.warn(`[Skyc Retry] ${label} failed (${err?.message || err}); retrying in ${wait}ms`);
      await sleep(wait);
    }
  }
  throw lastErr;
}

/**
 * Runs resolvers in order and returns the first success. Rate-limit errors are
 * retried once per resolver before moving on, so a single 429 never kills the
 * whole extraction.
 */
export async function firstSuccess(resolvers, label = "extraction") {
  const errors = [];
  for (const [name, run] of resolvers) {
    try {
      const out = await withRetry(run, { attempts: isRetryableError(errors.at(-1)) ? 3 : 3, label: `${label}/${name}` });
      if (out) return out;
      errors.push(`${name}: empty result`);
    } catch (err) {
      errors.push(`${name}: ${err?.message || err}`);
      console.warn(`[Skyc Scraper] ${label} server "${name}" failed:`, err?.message || err);
    }
  }
  throw new Error(`${label} failed on every server. ${errors.join(" | ")}`);
}
