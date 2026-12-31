// src-scrapers/lib/tokenHost.js
// Client for FastDL: its landing page hands out a k_exp / k_token pair that the
// search request must repeat. The answer is HTML with one link per file.
import { decodeEntities, textOf } from "./html.js";

const PAGE = "https://fastdl.to/en";
const ORIGIN = "https://fastdl.to";

let cachedTokens = null;

function jwtTarget(url) {
  const m = String(url).match(/token=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/);
  if (!m) return "";
  try {
    const payload = m[1].split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(
      typeof atob === "function" ? atob(payload) : Buffer.from(payload, "base64").toString("utf-8")
    );
    return String(json.url || json.filename || "");
  } catch (_) {
    return "";
  }
}

function linkType(href, label) {
  const text = label.toLowerCase();
  if (text.includes("thumbnail")) return "cover";
  if (text.includes("photo") || text.includes("image")) return "photo";
  if (text.includes("mp3") || text.includes("audio") || text.includes("music")) return "audio";
  if (text.includes("video") || text.includes("mp4")) return "video";
  const target = jwtTarget(href) || href;
  if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(target)) return "photo";
  return /\.(mp3|m4a|aac|ogg)(\?|$)/i.test(target) ? "audio" : "video";
}

const BLOCKED_LINK_HOSTS = [
  "scloudsave.com", "soundloadmate.com", "play.google.com",
  "facebook.com", "tiktok.com", "instagram.com",
];

function isBlockedLinkHost(href) {
  try {
    const host = new URL(href).hostname.toLowerCase();
    return BLOCKED_LINK_HOSTS.some(domain => host === domain || host.endsWith(`.${domain}`));
  } catch (_) {
    return true;
  }
}

async function getTokens(fetchClient, forceRefresh = false) {
  if (!forceRefresh && cachedTokens && Date.now() - cachedTokens.at < 8 * 60 * 1000) return cachedTokens;

  const res = await fetchClient({
    url: PAGE,
    method: "GET",
    headers: { Accept: "text/html,application/xhtml+xml" },
    rawText: true,
  }, "FastDL");
  const html = typeof res === "string" ? res : res?.data || "";
  const exp = html.match(/k_exp\s*=\s*["']([^"']+)["']/)?.[1];
  const token = html.match(/k_token\s*=\s*["']([^"']+)["']/)?.[1];
  if (!exp || !token) throw new Error("FastDL did not hand out a request token.");

  cachedTokens = { exp, token, at: Date.now() };
  return cachedTokens;
}

async function postAjaxSearch(fetchClient, url, tokens) {
  const res = await fetchClient({
    url: `${ORIGIN}/api/ajaxSearch`,
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "X-Requested-With": "XMLHttpRequest",
      Origin: ORIGIN,
      Referer: PAGE,
    },
    data: new URLSearchParams({ q: url, vt: "reel", t: "media", lang: "en", v: "v2", k_exp: tokens.exp, k_token: tokens.token }).toString(),
  }, "FastDL");
  return typeof res === "string" ? { data: res } : res || {};
}

export async function searchTokenHost(fetchClient, url) {
  const reused = Boolean(cachedTokens && Date.now() - cachedTokens.at < 8 * 60 * 1000);
  let payload;
  try {
    payload = await postAjaxSearch(fetchClient, url, await getTokens(fetchClient));
    if (payload.status && payload.status !== "ok") {
      throw new Error(textOf(payload.mess) || "FastDL rejected the request.");
    }
  } catch (err) {
    cachedTokens = null;
    if (!reused) throw err;
    payload = await postAjaxSearch(fetchClient, url, await getTokens(fetchClient, true));
    if (payload.status && payload.status !== "ok") {
      throw new Error(textOf(payload.mess) || "FastDL rejected the request.");
    }
  }

  const html = typeof payload.data === "string" ? payload.data : "";
  if (!html || html.includes("Please paste a valid link")) throw new Error("FastDL could not read that link.");

  const seen = new Set();
  const formats = [];
  const photos = [];
  let cover = decodeEntities(html.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i)?.[1]);

  for (const [, hrefRaw, inner] of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeEntities(hrefRaw);
    if (!/^https?:/i.test(href) || seen.has(href)) continue;
    if (isBlockedLinkHost(href)) continue;
    seen.add(href);

    const label = textOf(inner);
    const type = linkType(href, label);
    if (type === "cover") {
      cover ||= href;
    } else if (type === "photo") {
      const n = photos.length + 1;
      photos.push({ id: `photo_${n}`, label: `Photo ${n}`, url: href, ext: "jpg", type });
    } else {
      formats.push({
        id: `${type}_${formats.length + 1}`,
        label: label || (type === "audio" ? "Audio" : "Video"),
        quality: type === "audio" ? "Audio" : "Original",
        type,
        ext: type === "audio" ? "mp3" : "mp4",
        url: href,
      });
    }
  }
  // A cover alone is not the post.
  if (!formats.length && !photos.length) throw new Error("FastDL returned no downloadable media.");

  return {
    platform: "instagram",
    title: textOf(html.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1]).slice(0, 90) || "Instagram Media",
    author: "Instagram",
    thumbnail: cover || photos[0]?.url || "",
    duration: 0,
    formats,
    photos,
  };
}
