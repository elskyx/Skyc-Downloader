// src-scrapers/lib/http.js
// Public pages are served to a client that says what it is. The copied Chrome
// User-Agent is what made Bandcamp, Bilibili and Instagram refuse Skyc.
export const CLIENT_UA = "media-downloader/1.0";

// Douyin and RedNote publish their share pages for phones only.
export const PHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

/** Fetches a public web page as text. */
export async function fetchPage(fetchClient, url, name, headers = {}) {
  return (await fetchPageWithUrl(fetchClient, url, name, headers)).html;
}

/**
 * Same, plus the address after redirects. Apps up to v1.8.95 ignore `withUrl`
 * and answer with the text only, so `url` can be empty.
 */
export async function fetchPageWithUrl(fetchClient, url, name, headers = {}) {
  const res = await fetchClient({
    method: "GET",
    url,
    rawText: true,
    withUrl: true,
    headers: { "User-Agent": CLIENT_UA, Accept: "text/html", "Accept-Language": "en-US,en;q=0.9", ...headers },
  }, name);
  if (typeof res === "string") return { html: res, url: "" };
  return { html: typeof res?.body === "string" ? res.body : "", url: res?.url || "" };
}

/** Fetches a public JSON endpoint. */
export async function fetchJson(fetchClient, url, name, headers = {}) {
  const res = await fetchClient({
    method: "GET",
    url,
    headers: { "User-Agent": CLIENT_UA, Accept: "application/json", ...headers },
  }, name);
  return typeof res === "string" ? JSON.parse(res) : res;
}

/** Names one of several files. File names are cut at 80 characters, so the number must fit. */
export function numberedTitle(title, suffix) {
  return `${title.slice(0, 60).trim()} (${suffix})`;
}

/** An answer from the platform itself: asking another server will not change it. */
export function finalError(message) {
  return Object.assign(new Error(message), { final: true });
}
