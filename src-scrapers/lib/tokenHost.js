// src-scrapers/lib/tokenHost.js
// Shared client for the FastDL/TikFast style hosts: they gate /api/ajaxSearch
// behind a k_exp / k_token pair scraped from the landing page. One handshake,
// one POST, then parse whatever download anchors the response HTML carries.

const ENTRY = {
  instagram: { page: "https://fastdl.to/en", origin: "https://fastdl.to", vt: "reel" },
  tiktok: { page: "https://tikfast.app/en", origin: "https://tikfast.app", vt: "tt" },
};

const tokenCache = new Map();

function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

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

function isImageLink(href, label) {
  const text = String(label || "").toLowerCase();
  if (text.includes("thumbnail") || text.includes("photo") || text.includes("image")) return true;
  if (text.includes("video") || text.includes("mp4") || text.includes("mp3") || text.includes("audio")) return false;
  const target = jwtTarget(href) || href;
  return /\.(jpe?g|png|webp|gif)(\?|$)/i.test(target);
}

function isAudioLink(href, label) {
  const text = String(label || "").toLowerCase();
  if (text.includes("mp3") || text.includes("audio") || text.includes("music")) return true;
  const target = jwtTarget(href) || href;
  return /\.(mp3|m4a|aac|ogg)(\?|$)/i.test(target);
}

async function getTokens(fetchClient, kind) {
  const cfg = ENTRY[kind];
  const cached = tokenCache.get(kind);
  if (cached && Date.now() - cached.at < 8 * 60 * 1000) return cached;

  const res = await fetchClient(
    {
      url: cfg.page,
      method: "GET",
      headers: { Accept: "text/html,application/xhtml+xml" },
      expectHtml: true,
      rawText: true,
    },
    kind === "tiktok" ? "TikFast" : "FastDL"
  );
  const html = typeof res === "string" ? res : res?.data || "";
  const exp = (html.match(/k_exp\s*=\s*["']([^"']+)["']/) || [])[1];
  const token = (html.match(/k_token\s*=\s*["']([^"']+)["']/) || [])[1];
  if (!exp || !token) throw new Error(`${cfg.origin} did not hand out a request token.`);

  const tokens = { exp, token, at: Date.now() };
  tokenCache.set(kind, tokens);
  return tokens;
}

export async function searchTokenHost(fetchClient, kind, url) {
  const cfg = ENTRY[kind];
  const { exp, token } = await getTokens(fetchClient, kind);
  const serverName = kind === "tiktok" ? "TikFast" : "FastDL";

  const body = new URLSearchParams({
    q: url,
    vt: cfg.vt,
    t: "media",
    lang: "en",
    v: "v2",
    k_exp: exp,
    k_token: token,
  }).toString();

  const res = await fetchClient(
    {
      url: `${cfg.origin}/api/ajaxSearch`,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
        Origin: cfg.origin,
        Referer: `${cfg.origin}/en`,
      },
      data: body,
    },
    serverName
  );

  const payload = typeof res === "string" ? { data: res } : res || {};
  const html = typeof payload.data === "string" ? payload.data : "";
  if (!html || html.includes("Please paste a valid link")) {
    throw new Error(`${serverName} could not read that link.`);
  }
  if (/belongs to TikTok/i.test(html)) {
    throw new Error("That link is a TikTok URL, not Instagram.");
  }
  if (payload.status && payload.status !== "ok") {
    throw new Error(payload.mess ? decodeEntities(payload.mess).replace(/<[^>]+>/g, "") : `${serverName} rejected the request.`);
  }

  const titleRaw = (html.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i) || [])[1] || "";
  const title = decodeEntities(titleRaw.replace(/<[^>]+>/g, "")).trim().slice(0, 90);

  const thumb = decodeEntities(
    (html.match(/<img[^>]+(?:data-src|src)="([^"]+)"/i) || [])[1] || ""
  );

  const seen = new Set();
  const formats = [];
  const photos = [];
  const anchors = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];

  for (const [, hrefRaw, innerRaw] of anchors) {
    const href = decodeEntities(hrefRaw);
    if (!/^https?:/i.test(href)) continue;
    if (/scloudsave|soundloadmate|play\.google|facebook\.com|tiktok\.com|instagram\.com/i.test(href)) continue;

    const label = decodeEntities(innerRaw.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (seen.has(href)) continue;
    seen.add(href);

    if (isImageLink(href, label)) {
      photos.push({
        id: `photo_${photos.length + 1}`,
        label: label || `Photo ${photos.length + 1}`,
        url: href,
        ext: "jpg",
        type: "photo",
      });
      continue;
    }

    const audio = isAudioLink(href, label);
    formats.push({
      id: `${audio ? "audio" : "video"}_${formats.length + 1}`,
      label: label || (audio ? "Audio" : "Video"),
      quality: audio ? "Audio 128kbps" : /hd/i.test(label) ? "HD 1080p" : "Standard",
      type: audio ? "audio" : "video",
      ext: audio ? "mp3" : "mp4",
      url: href,
    });
  }

  if (!formats.length && !photos.length) throw new Error(`${serverName} returned no downloadable media.`);

  return {
    platform: kind,
    title: title || (kind === "tiktok" ? "TikTok Media" : "Instagram Media"),
    author: kind === "instagram" ? "Instagram Creator" : "TikTok User",
    thumbnail: thumb || photos[0]?.url || "",
    duration: 0,
    formats,
    photos,
    hasPdfOption: photos.length > 1,
  };
}
