"use strict";
var __SkycScraperEngine = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src-scrapers/index.js
  var index_exports = {};
  __export(index_exports, {
    MEDIA_PREFIX_BYTES: () => MEDIA_PREFIX_BYTES,
    PLATFORM_REGISTRY: () => PLATFORM_REGISTRY,
    SCRAPER_VERSION: () => SCRAPER_VERSION,
    checkMediaFile: () => checkMediaFile,
    detectPlatform: () => detectPlatform,
    extractMedia: () => extractMedia,
    needsResolving: () => needsResolving,
    resolveMedia: () => resolveMedia,
    withExtension: () => withExtension,
    withRetry: () => withRetry
  });

  // public/js/utils/urlUtils.js
  function detectPlatform(url) {
    if (!url) return "unknown";
    let hostname;
    try {
      const parsed = new URL(url.includes("://") ? url : `https://${url}`);
      if (!["http:", "https:"].includes(parsed.protocol)) return "generic";
      hostname = parsed.hostname.replace(/\.$/, "");
    } catch {
      return "generic";
    }
    const matches = (domain) => hostname === domain || hostname.endsWith(`.${domain}`);
    if (matches("tiktok.com")) return "tiktok";
    if (matches("douyin.com") || matches("iesdouyin.com")) return "douyin";
    if (matches("instagram.com")) return "instagram";
    if (matches("youtube.com") || matches("youtu.be")) return "youtube";
    if (matches("twitter.com") || matches("x.com")) return "twitter";
    if (matches("spotify.com")) return "spotify";
    if (matches("music.apple.com")) return "applemusic";
    if (/(^|\.)pinterest\.(com|[a-z]{2}|com?\.[a-z]{2})$/.test(hostname) || matches("pin.it")) return "pinterest";
    if (matches("facebook.com") || matches("fb.watch")) return "facebook";
    if (matches("threads.com") || matches("threads.net")) return "threads";
    if (matches("bandcamp.com")) return "bandcamp";
    if (matches("pixiv.net")) return "pixiv";
    if (matches("bilibili.com") || matches("b23.tv")) return "bilibili";
    if (["xiaohongshu.com", "rednote.com", "xhslink.com", "xhslink.cn"].some(matches)) return "rednote";
    if (matches("reddit.com") || matches("redd.it")) return "reddit";
    if ([
      "terabox.com",
      "terabox.app",
      "teraboxapp.com",
      "1024tera.com",
      "1024terabox.com",
      "terasharelink.com",
      "freeterabox.com",
      "nephobox.com"
    ].some(matches)) return "terabox";
    return "generic";
  }

  // public/js/utils/mediaFile.js
  var MEDIA_PREFIX_BYTES = 512;
  var MP4_BOXES = /* @__PURE__ */ new Set(["ftyp", "styp", "moov", "moof", "mdat", "free", "skip", "wide", "sidx"]);
  var PHOTO_BRANDS = {
    avif: "avif",
    avis: "avif",
    heic: "heic",
    heix: "heic",
    hevc: "heic",
    hevx: "heic",
    mif1: "heic",
    msf1: "heic"
  };
  var SAME_CONTAINER = {
    mp4: ["mp4", "m4v", "mov", "3gp", "m4a", "m4b"],
    webm: ["webm", "mkv", "mka", "weba"],
    ogg: ["ogg", "oga", "ogv", "opus"],
    jpg: ["jpg", "jpeg"],
    heic: ["heic", "heif"],
    ts: ["ts", "m2ts", "mts"]
  };
  var LOSSLESS = ["flac", "wav"];
  var MEDIA_KINDS = ["video", "audio", "photo"];
  function identifyMedia(bytes) {
    const text = (from, to) => String.fromCharCode(...bytes.subarray(from, to));
    const starts = (...magic) => magic.every((byte, i) => bytes[i] === byte);
    const media = (ext, ...kinds) => ({ ext, kinds });
    if (starts(255, 216, 255)) return media("jpg", "photo");
    if (starts(137, 80, 78, 71)) return media("png", "photo");
    if (/^GIF8[79]a$/.test(text(0, 6))) return media("gif", "photo");
    if (text(0, 4) === "RIFF") {
      const form = text(8, 12);
      if (form === "WEBP") return media("webp", "photo");
      if (form === "WAVE") return media("wav", "audio");
      if (form === "AVI ") return media("avi", "video");
    }
    if (text(0, 3) === "ID3") return media("mp3", "audio");
    if (text(0, 4) === "fLaC") return media("flac", "audio");
    if (text(0, 4) === "OggS") return media("ogg", "audio", "video");
    if (text(0, 3) === "FLV") return media("flv", "video");
    if (starts(26, 69, 223, 163)) return media("webm", "video", "audio");
    if (bytes[0] === 71 && bytes[188] === 71) return media("ts", "video");
    if (bytes[0] === 255 && (bytes[1] & 246) === 240) return media("aac", "audio");
    if (bytes[0] === 255 && (bytes[1] & 224) === 224) {
      const layer = bytes[1] >> 1 & 3;
      const version = bytes[1] >> 3 & 3;
      const usable = version !== 1 && bytes[2] >> 4 !== 15 && (bytes[2] >> 2 & 3) !== 3;
      if ((layer === 1 || layer === 2) && usable) return media("mp3", "audio");
    }
    const box = text(4, 8);
    if (MP4_BOXES.has(box)) {
      const photo = box === "ftyp" && PHOTO_BRANDS[text(8, 12)];
      return photo ? media(photo, "photo") : media("mp4", "video", "audio");
    }
    return null;
  }
  function documentType(bytes, mime) {
    const text = new TextDecoder().decode(bytes).trimStart();
    if (!text) return "empty";
    if (mime.includes("mpegurl") || /^#EXTM3U/i.test(text)) return "playlist";
    if (mime === "text/html" || mime === "application/xhtml+xml" || /^<(?:!doctype\s+html\b|!--|(?:html|head|body|title|script|meta|div|form)\b)/i.test(text)) return "html";
    if (/[/+]json$/.test(mime) || /^\{\s*["}]/.test(text) || /^\[\s*(?:["{[\]\d-]|true|false|null)/.test(text)) return "json";
    if (/[/+]xml$/.test(mime) || /^<(?:\?xml\b|[a-z][\w:.-]*(?:\s|\/?>))/i.test(text)) return "xml";
    const printable = (byte) => byte >= 32 ? byte !== 127 : byte === 9 || byte === 10 || byte === 13;
    return mime.startsWith("text/") || bytes.every(printable) ? "text" : "";
  }
  var DOCUMENT_ERRORS = {
    empty: "Empty or incomplete download. Refresh the link and retry.",
    playlist: "The server returned a streaming playlist instead of a media file. Try another format.",
    html: "The server returned HTML instead of media. Check that the link is public.",
    json: "The server returned JSON instead of media. Try another format or refresh the link.",
    xml: "The server returned XML instead of media. Refresh the link and retry.",
    text: "The server returned text instead of media. Refresh the link and retry."
  };
  var DOCUMENT_ALIAS = { htm: "html", svg: "xml" };
  function checkMediaFile(bytes, { kind = "", ext = "", mime = "" } = {}) {
    const head = bytes.subarray(0, MEDIA_PREFIX_BYTES);
    const declared = ext.toLowerCase();
    const type = mime.split(";")[0].trim().toLowerCase();
    const found = identifyMedia(head);
    if (!found) {
      const document = documentType(head, type);
      const wanted = !MEDIA_KINDS.includes(kind) && (document === "text" || document === "playlist" || document === (DOCUMENT_ALIAS[declared] || declared));
      if (document && !wanted) throw new Error(DOCUMENT_ERRORS[document]);
    }
    if (!MEDIA_KINDS.includes(kind)) return declared;
    if (!found) {
      if (type.startsWith(kind === "photo" ? "image/" : kind + "/")) return declared;
      throw new Error(`The server did not return a recognisable ${kind} file. Try another format.`);
    }
    if (!found.kinds.includes(kind)) {
      throw new Error(`Expected ${kind}, but the server returned ${found.kinds[0]} (${found.ext.toUpperCase()}). Try another format.`);
    }
    if (LOSSLESS.includes(declared) && !LOSSLESS.includes(found.ext)) {
      throw new Error(`The source sent compressed ${found.ext.toUpperCase()} audio, not the ${declared.toUpperCase()} file that was requested.`);
    }
    if (kind === "audio" && found.ext === "mp4") return declared === "m4b" ? "m4b" : "m4a";
    return (SAME_CONTAINER[found.ext] || [found.ext]).includes(declared) ? declared : found.ext;
  }
  function withExtension(name, ext) {
    const current = name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1];
    if (!ext || current?.toLowerCase() === ext) return name;
    return (current ? name.slice(0, -current.length - 1) : name) + "." + ext;
  }

  // public/js/utils/retry.js
  var RETRYABLE = new RegExp([
    "\\b429\\b",
    "\\b50[234]\\b",
    "too many requests",
    "rate limit",
    "request/second",
    "time[d ]*out",
    "econnreset",
    "connection reset",
    "failed to connect",
    "error sending request",
    "fetch failed",
    "failed to fetch",
    "terminated",
    "stream read failed",
    "unexpected end of stream",
    "incomplete download"
  ].join("|"), "i");
  function isRetryableError(err) {
    return RETRYABLE.test(`${err?.message || err || ""} ${err?.status || ""} ${err?.statusCode || ""}`);
  }
  var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function withRetry(fn, { attempts = 3, baseDelay = 1100, within = 2e4, label = "request" } = {}) {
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

  // src-scrapers/lib/http.js
  var CLIENT_UA = "media-downloader/1.0";
  var PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
  async function fetchPage(fetchClient, url, name, headers = {}) {
    return (await fetchPageWithUrl(fetchClient, url, name, headers)).html;
  }
  async function fetchPageWithUrl(fetchClient, url, name, headers = {}) {
    const res = await fetchClient({
      method: "GET",
      url,
      rawText: true,
      withUrl: true,
      headers: { "User-Agent": CLIENT_UA, Accept: "text/html", "Accept-Language": "en-US,en;q=0.9", ...headers }
    }, name);
    if (typeof res === "string") return { html: res, url: "" };
    return { html: typeof res?.body === "string" ? res.body : "", url: res?.url || "" };
  }
  async function fetchJson(fetchClient, url, name, headers = {}) {
    const res = await fetchClient({
      method: "GET",
      url,
      headers: { "User-Agent": CLIENT_UA, Accept: "application/json", ...headers }
    }, name);
    return typeof res === "string" ? JSON.parse(res) : res;
  }
  function numberedTitle(title, suffix) {
    return `${title.slice(0, 60).trim()} (${suffix})`;
  }
  function finalError(message) {
    return Object.assign(new Error(message), { final: true });
  }

  // src-scrapers/lib/retry.js
  async function firstSuccess(sources, label = "Media") {
    const errors = [];
    for (const [name, run] of sources) {
      try {
        const result = await withRetry(run, { label: `${label}/${name}` });
        if (result) return result;
        errors.push(`${name}: empty result`);
      } catch (err) {
        if (err?.final) throw err;
        errors.push(`${name}: ${err?.message || err}`);
        console.warn(`[Skyc Scraper] ${label} source "${name}" failed:`, err?.message || err);
      }
    }
    throw new Error(`${label} could not be read. ${errors.join(" | ")}`);
  }

  // src-scrapers/platforms/tiktok.js
  var CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
  var TIKWM = "https://www.tikwm.com";
  async function viaTikWM(url, fetchClient) {
    const res = await fetchJson(fetchClient, `${TIKWM}/api/?hd=1&url=${encodeURIComponent(url)}`, "TikWM");
    const post = res?.data;
    if (res?.code !== 0 || !post) throw new Error(res?.msg || "TikWM rejected the link.");
    const link = (path) => path ? new URL(path, TIKWM).href : "";
    const ownLinks = detectPlatform(url) === "tiktok" && /^\d+$/.test(post.id);
    const video = (name) => ownLinks && post[name] ? `${TIKWM}/video/media/${name}/${post.id}.mp4` : link(post[name]);
    const photos = (Array.isArray(post.images) ? post.images : []).filter(Boolean).map((image, i) => ({
      id: `photo_${i + 1}`,
      label: `Photo ${i + 1}`,
      url: link(image),
      ext: "jpg",
      type: "photo"
    }));
    const formats = [];
    if (!photos.length) {
      const hd = video("hdplay");
      const sd = post.play !== post.hdplay && video("play");
      if (hd) formats.push({ id: "hd_nowm", label: "HD Video (No Watermark)", quality: "HD", type: "video", ext: "mp4", url: hd });
      if (sd) formats.push({ id: "sd_nowm", label: "Video (No Watermark)", quality: "Standard", type: "video", ext: "mp4", url: sd });
    }
    const music = link(post.music || post.music_info?.play);
    if (music) formats.push({ id: "audio_mp3", label: "Original Audio (MP3)", quality: "MP3", type: "audio", ext: "mp3", url: music });
    return {
      platform: "tiktok",
      title: post.title || "TikTok Media",
      author: post.author?.nickname || post.author?.unique_id || "TikTok User",
      authorAvatar: link(post.author?.avatar),
      thumbnail: link(post.cover) || photos[0]?.url || "",
      duration: post.duration || 0,
      formats,
      photos
    };
  }
  async function viaSsstik(url, fetchClient) {
    const html = await fetchClient({
      method: "POST",
      url: "https://ssstik.io/abc?url=dl",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "User-Agent": CHROME_UA,
        Referer: "https://ssstik.io/en",
        Origin: "https://ssstik.io"
      },
      data: { id: url, locale: "en", tt: "bXNj" },
      rawText: true
    }, "Ssstik");
    const links = [...String(html).matchAll(/href="(https:\/\/[^"]*(?:tikcdn|snapcdn)[^"]*)"/gi)].map((match) => match[1].replace(/&amp;/g, "&"));
    if (!links.length) throw new Error("Ssstik returned no download links.");
    return {
      platform: "tiktok",
      title: "TikTok Video",
      author: "TikTok User",
      thumbnail: "",
      duration: 0,
      formats: [{ id: "ssstik_1", label: "Video (No Watermark)", quality: "HD", type: "video", ext: "mp4", url: links[0] }],
      photos: []
    };
  }
  async function scrapeTikTok(url, fetchClient) {
    return firstSuccess([
      ["tikwm", () => viaTikWM(url, fetchClient)],
      ["ssstik", () => viaSsstik(url, fetchClient)]
    ], "TikTok");
  }

  // src-scrapers/lib/html.js
  var NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  function decodeEntities(text) {
    return String(text ?? "").replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (match, hex, dec, name) => {
      if (name) return NAMED[name.toLowerCase()] ?? match;
      const code = parseInt(hex || dec, hex ? 16 : 10);
      return code <= 1114111 ? String.fromCodePoint(code) : match;
    });
  }
  function attribute(html, pattern, name) {
    const tag = html.match(pattern)?.[0];
    const match = tag?.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
    return decodeEntities(match?.[1] ?? match?.[2]);
  }
  function metaContent(html, property) {
    return attribute(html, new RegExp(`<meta[^>]+(?:property|name)="${property}"[^>]*>`, "i"), "content").trim();
  }
  function textOf(html) {
    return decodeEntities(String(html ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  }
  function findObject(value, test) {
    if (!value || typeof value !== "object") return null;
    if (!Array.isArray(value) && test(value)) return value;
    for (const child of Object.values(value)) {
      const found = findObject(child, test);
      if (found) return found;
    }
    return null;
  }
  function findInPageData(html, marker, test) {
    for (const [, json] of html.matchAll(/<script[^>]+type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) {
      if (!json.includes(marker)) continue;
      try {
        const found = findObject(JSON.parse(json), test);
        if (found) return found;
      } catch {
      }
    }
    return null;
  }

  // src-scrapers/lib/metaPost.js
  var isWeb = (url) => /^https?:\/\//i.test(url || "");
  var area = (image) => (image.width || 0) * (image.height || 0);
  function findPost(html, code) {
    return findInPageData(html, code, (item) => item.code === code && ("image_versions2" in item || "video_versions" in item || "carousel_media" in item));
  }
  function largestImage(item) {
    const images = (item.image_versions2?.candidates || []).filter((image) => isWeb(image.url));
    return images.reduce((best, image) => area(image) > area(best) ? image : best, images[0] || {}).url || "";
  }
  function describePost(post, platform, fallbackTitle) {
    const items = post.carousel_media?.length ? post.carousel_media : [post];
    const title = (post.caption?.text || "").split("\n")[0].trim().slice(0, 90) || fallbackTitle;
    const formats = [];
    const photos = [];
    const videoCount = items.filter((item) => isWeb(item.video_versions?.[0]?.url)).length;
    for (const item of items) {
      const videos = (item.video_versions || []).filter((video) => isWeb(video.url));
      if (videos.length) {
        const best = videos.reduce((a, b) => area(b) > area(a) ? b : a);
        const number = formats.length + 1;
        formats.push({
          id: `${platform}_video_${number}`,
          label: videoCount > 1 ? `Video ${number}` : "Video (MP4)",
          quality: best.height ? `${Math.min(best.width, best.height)}p` : "Original",
          type: "video",
          ext: "mp4",
          url: best.url,
          ...videoCount > 1 && { title: numberedTitle(title, `video ${number}`) }
        });
        continue;
      }
      const url = largestImage(item);
      if (url) photos.push({ id: `${platform}_photo_${photos.length + 1}`, label: `Photo ${photos.length + 1}`, url, ext: "jpg", type: "photo" });
    }
    if (!formats.length && !photos.length) return null;
    return {
      platform,
      title,
      author: post.user?.username ? `@${post.user.username}` : "",
      thumbnail: largestImage(items[0]) || photos[0]?.url || "",
      duration: Math.round(post.video_duration || 0),
      formats,
      photos
    };
  }

  // src-scrapers/lib/tokenHost.js
  var PAGE = "https://fastdl.to/en";
  var ORIGIN = "https://fastdl.to";
  var cachedTokens = null;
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
  var BLOCKED_LINK_HOSTS = [
    "scloudsave.com",
    "soundloadmate.com",
    "play.google.com",
    "facebook.com",
    "tiktok.com",
    "instagram.com"
  ];
  function isBlockedLinkHost(href) {
    try {
      const host = new URL(href).hostname.toLowerCase();
      return BLOCKED_LINK_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
    } catch (_) {
      return true;
    }
  }
  async function getTokens(fetchClient, forceRefresh = false) {
    if (!forceRefresh && cachedTokens && Date.now() - cachedTokens.at < 8 * 60 * 1e3) return cachedTokens;
    const res = await fetchClient({
      url: PAGE,
      method: "GET",
      headers: { Accept: "text/html,application/xhtml+xml" },
      rawText: true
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
        Referer: PAGE
      },
      data: new URLSearchParams({ q: url, vt: "reel", t: "media", lang: "en", v: "v2", k_exp: tokens.exp, k_token: tokens.token }).toString()
    }, "FastDL");
    return typeof res === "string" ? { data: res } : res || {};
  }
  async function searchTokenHost(fetchClient, url) {
    const reused = Boolean(cachedTokens && Date.now() - cachedTokens.at < 8 * 60 * 1e3);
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
    const seen = /* @__PURE__ */ new Set();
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
          url: href
        });
      }
    }
    if (!formats.length && !photos.length) throw new Error("FastDL returned no downloadable media.");
    return {
      platform: "instagram",
      title: textOf(html.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1]).slice(0, 90) || "Instagram Media",
      author: "Instagram",
      thumbnail: cover || photos[0]?.url || "",
      duration: 0,
      formats,
      photos
    };
  }

  // src-scrapers/platforms/instagram.js
  var POST_PATH = /instagram\.com\/(?:[^/?#]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;
  async function resolvePost(url, fetchClient) {
    let match = url.match(POST_PATH);
    if (/instagram\.com\/share\//i.test(url)) {
      const page = await fetchPageWithUrl(fetchClient, url, "Instagram Share");
      match = page.url.match(POST_PATH) || metaContent(page.html, "og:url").match(POST_PATH);
    }
    if (!match) throw finalError("Use the link of an Instagram post or reel.");
    const kind = match[1].toLowerCase().replace("reels", "reel");
    return { code: match[2], page: `https://www.instagram.com/${kind}/${match[2]}/` };
  }
  async function viaPublicPage(post, fetchClient) {
    const html = await fetchPage(fetchClient, post.page, "Instagram");
    const data = findPost(html, post.code);
    const media = data && describePost(data, "instagram", "Instagram Post");
    if (!media) throw new Error("Instagram did not show this post to visitors.");
    return media;
  }
  async function viaFastDl(post, fetchClient) {
    return searchTokenHost(fetchClient, post.page);
  }
  async function viaEmbed(post, fetchClient) {
    const html = await fetchPage(fetchClient, `https://www.instagram.com/p/${post.code}/embed/captioned/`, "Instagram Embed");
    const image = attribute(html, /<img[^>]+class="EmbeddedMediaImage"[^>]*>/i, "src");
    if (!/data-media-type="GraphImage"/.test(html) || !image) throw new Error("The embed does not contain the full post.");
    const authorText = textOf(html.match(/<a[^>]+class="UsernameText[^>]*>([\s\S]*?)<\/a>/i)?.[1]);
    const authorHref = attribute(html, /<a[^>]+class="UsernameText[^>]*>/i, "href");
    let handle = authorText;
    if (!handle && authorHref) {
      try {
        handle = new URL(authorHref, "https://www.instagram.com").pathname.replace(/^\/+|\/+$/g, "");
      } catch (_) {
      }
    }
    return {
      platform: "instagram",
      title: "Instagram Photo",
      author: handle ? handle.startsWith("@") ? handle : `@${handle}` : "Instagram",
      thumbnail: image,
      duration: 0,
      formats: [],
      photos: [{ id: "instagram_photo_1", label: "Photo 1", url: image, ext: "jpg", type: "photo" }]
    };
  }
  async function scrapeInstagram(url, fetchClient) {
    const post = await resolvePost(url, fetchClient);
    return firstSuccess([
      ["instagram", () => viaPublicPage(post, fetchClient)],
      ["fastdl", () => viaFastDl(post, fetchClient)],
      ["embed", () => viaEmbed(post, fetchClient)]
    ], "Instagram");
  }

  // src-scrapers/platforms/youtube.js
  var CONVERTER = "https://hub.convert1s.com/api/download";
  var VIDEO_ID = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|shorts\/|live\/|watch\?(?:[^#]*&)?v=))([\w-]{11})/i;
  var FORMATS = [
    { token: "1080p", label: "Video (up to 1080p)", quality: "1080p", type: "video", ext: "mp4" },
    { token: "mp4", label: "Video (up to 720p)", quality: "720p", type: "video", ext: "mp4" },
    { token: "360p", label: "Video (up to 360p)", quality: "360p", type: "video", ext: "mp4" },
    { token: "mp3", label: "Audio Only (MP3 128kbps)", quality: "128kbps", type: "audio", ext: "mp3" }
  ];
  var watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
  async function scrapeYouTube(url, fetchClient) {
    const id = url.match(VIDEO_ID)?.[1];
    if (!id) throw new Error("Use the link of a YouTube video, short or live recording.");
    let info = {};
    try {
      info = await fetchJson(fetchClient, `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(id))}`, "YouTube");
    } catch (err) {
      if (/\b(400|404)\b|not found/i.test(err?.message || "")) {
        throw finalError("This YouTube video is private or no longer exists.");
      }
      console.warn("[Skyc Scraper] YouTube details are unavailable:", err?.message || err);
    }
    return {
      platform: "youtube",
      title: info?.title || "YouTube Video",
      author: info?.author_name || "YouTube",
      thumbnail: info?.thumbnail_url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      duration: 0,
      formats: FORMATS.map(({ token, ...format }) => ({ id: `yt_${token}`, ...format, url: `youtube_resolve:${token}:${id}` })),
      photos: []
    };
  }
  async function viaCobalt(instance, id, token, fetchClient) {
    const res = await fetchClient({
      method: "POST",
      url: instance.replace(/\/*$/, "/"),
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": CLIENT_UA },
      data: {
        url: watchUrl(id),
        videoQuality: token === "1080p" ? "1080" : token === "360p" ? "360" : "720",
        audioFormat: "mp3",
        downloadMode: token === "mp3" ? "audio" : "auto"
      }
    }, "Cobalt");
    if (!res?.url) throw new Error(res?.error?.code || "Cobalt returned no file.");
    return res.url;
  }
  async function viaConverter(id, token, fetchClient, { onProgress, isCancelled, wait }) {
    const quality = token === "mp4" ? "720p" : token;
    const job = await withRetry(() => fetchClient({
      method: "POST",
      url: CONVERTER,
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": CLIENT_UA },
      data: {
        url: watchUrl(id),
        output: token === "mp3" ? { type: "audio", format: "mp3" } : { type: "video", format: "mp4", quality },
        ...token === "mp3" && { audio: { bitrate: "128k" } }
      }
    }, "YouTube converter"), { label: "YouTube converter" });
    if (!job?.statusUrl) throw new Error(job?.error?.message || "the converter did not accept this video");
    const note = job.qualityChanged && job.selectedQuality ? `Best available is ${job.selectedQuality}` : "Preparing file";
    const deadline = Date.now() + 5 * 6e4;
    let misses = 0;
    while (Date.now() < deadline) {
      await wait(1500);
      if (isCancelled()) throw new Error("Download cancelled");
      let state;
      try {
        state = await fetchJson(fetchClient, job.statusUrl, "YouTube converter");
        misses = 0;
      } catch (err) {
        if (++misses === 4) throw err;
        continue;
      }
      if (state?.downloadUrl) return state.downloadUrl;
      if (/fail|error/i.test(state?.status || "")) throw new Error(state.error?.message || state.message || "the conversion failed");
      onProgress(Math.min(95, 20 + Math.round((state?.progress || 0) * 0.75)), note);
    }
    throw new Error("the conversion took longer than five minutes");
  }
  async function resolveYouTube(token, fetchClient, {
    onProgress = () => {
    },
    isCancelled = () => false,
    cobaltUrl = "",
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  } = {}) {
    const [, format = "mp4", id = ""] = token.split(":");
    if (!/^[\w-]{11}$/.test(id)) throw new Error("Invalid YouTube link. Analyze it again.");
    const reasons = [];
    if (/^https?:\/\//i.test(cobaltUrl)) {
      onProgress(10, "Asking your Cobalt instance");
      try {
        return await viaCobalt(cobaltUrl, id, format, fetchClient);
      } catch (err) {
        reasons.push(`Cobalt: ${err?.message || err}`);
      }
    }
    onProgress(15, "Preparing file");
    try {
      return await viaConverter(id, format, fetchClient, { onProgress, isCancelled, wait });
    } catch (err) {
      if (isCancelled()) throw err;
      reasons.push(err?.message || String(err));
    }
    throw new Error(`YouTube file is not available right now (${reasons.join("; ")}). Try again later or set your own Cobalt instance.`);
  }

  // src-scrapers/platforms/twitter.js
  function videoOptions(video, number, total, title) {
    const name = total > 1 ? `Video ${number}` : "Video";
    const extra = total > 1 ? { title: numberedTitle(title, `video ${number}`) } : {};
    const files = (video.formats || []).filter((file) => file.container === "mp4" && file.url).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    if (!files.length) files.push({ url: video.url });
    return files.map((file, i) => {
      const size = file.url?.match(/\/(\d+)x(\d+)\//);
      const height = size ? Math.min(+size[1], +size[2]) : i === 0 ? Math.min(video.width || 0, video.height || 0) : 0;
      const quality = height ? `${height}p` : i === 0 ? "Best" : "Lower quality";
      return {
        id: `twitter_video_${number}_${i + 1}`,
        label: `${name} (${quality})`,
        quality,
        type: "video",
        ext: "mp4",
        url: file.url,
        ...extra
      };
    });
  }
  function describe({ text, name, handle, avatar, videos, photos }) {
    if (!videos.length && !photos.length) throw finalError("This X post has no photo or video.");
    const title = (text || "").replace(/\s*https:\/\/t\.co\/\S+/g, "").trim() || "X Post";
    return {
      platform: "twitter",
      title,
      author: handle ? `${name || handle} (@${handle})` : name || "X",
      authorAvatar: avatar || "",
      thumbnail: videos[0]?.thumbnail_url || photos[0] || "",
      duration: Math.round(videos[0]?.duration || 0),
      formats: videos.flatMap((video, i) => videoOptions(video, i + 1, videos.length, title)),
      photos: photos.map((url, i) => ({ id: `twitter_photo_${i + 1}`, label: `Photo ${i + 1}`, url, ext: "jpg", type: "photo" }))
    };
  }
  async function viaFxTwitter(id, fetchClient) {
    const post = (await fetchJson(fetchClient, `https://api.fxtwitter.com/status/${id}`, "FxTwitter"))?.tweet;
    if (!post) throw new Error("FxTwitter returned no post.");
    return describe({
      text: post.text,
      name: post.author?.name,
      handle: post.author?.screen_name,
      avatar: post.author?.avatar_url,
      videos: post.media?.videos || [],
      photos: (post.media?.photos || []).map((photo) => photo.url).filter(Boolean)
    });
  }
  async function viaVxTwitter(id, fetchClient) {
    const post = await fetchJson(fetchClient, `https://api.vxtwitter.com/status/${id}`, "VxTwitter");
    const media = Array.isArray(post?.media_extended) ? post.media_extended : [];
    if (!post?.tweetID) throw new Error("VxTwitter returned no post.");
    return describe({
      text: post.text,
      name: post.user_name,
      handle: post.user_screen_name,
      avatar: post.user_profile_image_url,
      videos: media.filter((item) => item.type !== "image" && item.url).map((item) => ({
        url: item.url,
        width: item.size?.width,
        height: item.size?.height,
        thumbnail_url: item.thumbnail_url,
        duration: (item.duration_millis || 0) / 1e3
      })),
      photos: media.filter((item) => item.type === "image" && item.url).map((item) => item.url)
    });
  }
  async function scrapeTwitter(url, fetchClient) {
    const id = url.match(/status(?:es)?\/(\d+)/i)?.[1];
    if (!id) throw new Error("Use the link of an X post, for example x.com/name/status/123.");
    return firstSuccess([
      ["fxtwitter", () => viaFxTwitter(id, fetchClient)],
      ["vxtwitter", () => viaVxTwitter(id, fetchClient)]
    ], "X");
  }

  // src-scrapers/platforms/spotify.js
  async function scrapeSpotify(url, fetchClient) {
    const id = url.match(/track[/:]([A-Za-z0-9]{10,})/)?.[1];
    if (!id) throw new Error("Use the link of a single Spotify track.");
    return firstSuccess([["embed", async () => {
      const html = await fetchPage(fetchClient, `https://open.spotify.com/embed/track/${id}`, "Spotify");
      const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
      const track = json && JSON.parse(json).props?.pageProps?.state?.data?.entity;
      if (!track) throw new Error("Spotify returned no track data.");
      if (!track.audioPreview?.url) throw finalError("Spotify has no public preview for this track.");
      const name = track.name || track.title || "Spotify Track";
      const covers = [...track.visualIdentity?.image || []].sort((a, b) => (b.maxWidth || 0) - (a.maxWidth || 0));
      return {
        platform: "spotify",
        title: `${name} (Preview)`,
        author: (track.artists || []).map((artist) => artist.name).filter(Boolean).join(", ") || "Spotify",
        thumbnail: covers[0]?.url || "",
        duration: 30,
        formats: [{
          id: "spotify_preview",
          label: "Official 30-second preview (MP3)",
          quality: "Preview",
          type: "audio",
          ext: "mp3",
          url: track.audioPreview.url
        }],
        photos: []
      };
    }]], "Spotify");
  }

  // src-scrapers/platforms/applemusic.js
  async function scrapeAppleMusic(url, fetchClient) {
    const link = new URL(url);
    const id = link.searchParams.get("i") || link.pathname.match(/\/song\/(?:[^/]+\/)?(\d+)/)?.[1];
    if (!id) throw new Error("Use the link of a single Apple Music song.");
    const country = link.pathname.match(/^\/([a-z]{2})\//i)?.[1] || "us";
    return firstSuccess([["catalogue", async () => {
      const res = await fetchJson(fetchClient, `https://itunes.apple.com/lookup?id=${id}&country=${country}`, "Apple Music");
      const song = res?.results?.[0];
      if (!song?.previewUrl) throw finalError("Apple Music has no public preview for this song.");
      return {
        platform: "applemusic",
        title: `${song.trackName || "Apple Music Song"} (Preview)`,
        author: song.artistName || "Apple Music",
        thumbnail: (song.artworkUrl100 || "").replace("100x100", "600x600"),
        duration: 30,
        formats: [{
          id: "apple_preview",
          label: "Official 30-second preview (M4A)",
          quality: "Preview",
          type: "audio",
          ext: "m4a",
          url: song.previewUrl
        }],
        photos: []
      };
    }]], "Apple Music");
  }

  // src-scrapers/platforms/pinterest.js
  var isVideoFile = (url) => /^https?:\/\/[^?#]+\.mp4(?:[?#]|$)/i.test(url || "");
  function extractPinId(url, html = "") {
    if (url) {
      const directMatch = url.match(/pin\/(\d+)/i);
      if (directMatch) return directMatch[1];
    }
    if (html) {
      const canonicalMatch = html.match(/<link [^>]*rel="canonical"[^>]*href="[^"]*pin\/(\d+)/i) || html.match(/<meta [^>]*property="og:url"[^>]*content="[^"]*pin\/(\d+)/i) || html.match(/pinterest\.com\/pin\/(\d+)/i) || html.match(/"pin_id":\s*"(\d+)"/i) || html.match(/"pins":\s*\{\s*"(\d+)"/i);
      if (canonicalMatch) return canonicalMatch[1];
    }
    return null;
  }
  function parsePinterestHtml(html, fallbackUrl = "") {
    let title = "Pinterest Pin";
    let author = "Pinterest Creator";
    let thumbnail = "";
    const formats = [];
    const photos = [];
    const ldMatches = [...html.matchAll(/<script [^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
    for (const m of ldMatches) {
      try {
        const ld = JSON.parse(m[1]);
        if (ld.headline && title === "Pinterest Pin") title = ld.headline.trim();
        if (ld.author?.name && author === "Pinterest Creator") author = ld.author.name.trim();
        if (ld.image) {
          const rawImgs = Array.isArray(ld.image) ? ld.image : [ld.image];
          for (const rawImg of rawImgs) {
            const imgUrl = typeof rawImg === "string" ? rawImg : rawImg.url || rawImg.contentUrl;
            if (imgUrl && !photos.some((p) => p.url === imgUrl)) {
              const ext = imgUrl.toLowerCase().endsWith(".png") ? "png" : "jpg";
              photos.push({
                id: `pin_photo_${photos.length + 1}`,
                label: photos.length === 0 ? "Original Resolution Image" : `Original Image ${photos.length + 1}`,
                url: imgUrl,
                ext,
                type: "photo"
              });
            }
          }
        }
        const video = ld["@type"] === "VideoObject" ? ld : ld.video;
        if (video) {
          const vidUrl = typeof video === "string" ? video : video.contentUrl || video.embedUrl;
          if (isVideoFile(vidUrl) && !formats.some((f) => f.url === vidUrl)) {
            formats.push({
              id: `pin_video_${formats.length + 1}`,
              label: "Pinterest Video (MP4)",
              quality: "HD 720p",
              type: "video",
              ext: "mp4",
              url: vidUrl
            });
          }
        }
      } catch (_) {
      }
    }
    const stateMatches = [
      html.match(/<script [^>]*id="__PWS_INITIAL_PROPS__"[^>]*>([\s\S]*?)<\/script>/i),
      html.match(/<script [^>]*id="__PWS_DATA__"[^>]*>([\s\S]*?)<\/script>/i)
    ];
    for (const sm of stateMatches) {
      if (!sm) continue;
      try {
        let findPins2 = function(obj, depth = 0) {
          if (!obj || depth > 8 || typeof obj !== "object" || visited.has(obj)) return;
          visited.add(obj);
          if (obj.images?.orig?.url || obj.videos?.video_list || obj.story_pin_data) {
            if (obj.title && title === "Pinterest Pin") title = obj.title.trim();
            if (obj.grid_title && title === "Pinterest Pin") title = obj.grid_title.trim();
            if (obj.pinner?.full_name && author === "Pinterest Creator") author = obj.pinner.full_name;
            else if (obj.pinner?.username && author === "Pinterest Creator") author = obj.pinner.username;
            if (obj.images?.orig?.url) {
              const u = obj.images.orig.url;
              if (!photos.some((p) => p.url === u)) {
                photos.push({
                  id: `pin_photo_${photos.length + 1}`,
                  label: photos.length === 0 ? "Original Resolution Image" : `Original Image ${photos.length + 1}`,
                  url: u,
                  ext: u.toLowerCase().endsWith(".png") ? "png" : "jpg",
                  type: "photo"
                });
              }
            }
            if (obj.videos?.video_list) {
              for (const [k, v] of Object.entries(obj.videos.video_list)) {
                if (isVideoFile(v?.url) && !formats.some((f) => f.url === v.url)) {
                  formats.push({
                    id: `pin_video_${k}`,
                    label: `Pinterest Video (${k.replace(/^V_/, "")})`,
                    quality: k.replace(/^V_/, ""),
                    type: "video",
                    ext: "mp4",
                    url: v.url
                  });
                }
              }
            }
            if (obj.story_pin_data?.pages && Array.isArray(obj.story_pin_data.pages)) {
              for (const page of obj.story_pin_data.pages) {
                const pageImg = page.blocks?.[0]?.image?.images?.orig?.url;
                if (pageImg && !photos.some((p) => p.url === pageImg)) {
                  photos.push({
                    id: `pin_photo_${photos.length + 1}`,
                    label: `Story Photo ${photos.length + 1}`,
                    url: pageImg,
                    ext: pageImg.toLowerCase().endsWith(".png") ? "png" : "jpg",
                    type: "photo"
                  });
                }
              }
            }
          }
          for (const k of Object.keys(obj)) {
            findPins2(obj[k], depth + 1);
          }
        };
        var findPins = findPins2;
        const data = JSON.parse(sm[1]);
        const visited = /* @__PURE__ */ new WeakSet();
        findPins2(data);
      } catch (_) {
      }
    }
    if (title === "Pinterest Pin") {
      const ogTitle = html.match(/<meta [^>]*property="og:title"[^>]*content="([^"]+)"/i) || html.match(/<title>([^<]+)<\/title>/i);
      if (ogTitle) {
        title = decodeEntities(ogTitle[1]).replace(/\s*\|\s*Pinterest$/i, "").trim();
      }
    }
    const ogVideoRaw = html.match(/<meta [^>]*property="og:video(?::secure_url)?"[^>]*content="([^"]+)"/i)?.[1];
    const ogVideoUrl = decodeEntities(ogVideoRaw);
    if (isVideoFile(ogVideoUrl) && !formats.some((f) => f.url === ogVideoUrl)) {
      formats.push({
        id: "pin_video_og",
        label: "Pinterest Video (MP4)",
        quality: "HD 720p",
        type: "video",
        ext: "mp4",
        url: ogVideoUrl
      });
    }
    const searchPage = !formats.length && !photos.length;
    const origMatches = [...(searchPage ? html : "").matchAll(/(?<!url\(["']?)https:\/\/i\.pinimg\.com\/originals\/[a-zA-Z0-9_\-\/]+\.(?:jpg|png|webp)/gi)].map((m) => m[0]);
    for (const imgUrl of new Set(origMatches)) {
      if (imgUrl.includes("75x75") || imgUrl.includes("avatar")) continue;
      if (!photos.some((p) => p.url === imgUrl)) {
        photos.push({
          id: `pin_photo_${photos.length + 1}`,
          label: photos.length === 0 ? "Original Resolution Image" : `Original Image ${photos.length + 1}`,
          url: imgUrl,
          ext: imgUrl.toLowerCase().endsWith(".png") ? "png" : "jpg",
          type: "photo"
        });
      }
    }
    const vidMatches = [...(searchPage ? html : "").matchAll(/https:\/\/v\d*\.pinimg\.com\/videos\/[a-zA-Z0-9_\-\/]+\.mp4/gi)].map((m) => m[0]);
    for (const vidUrl of new Set(vidMatches)) {
      if (!formats.some((f) => f.url === vidUrl)) {
        formats.push({
          id: `pin_video_${formats.length + 1}`,
          label: "Pinterest Video (MP4)",
          quality: "HD",
          type: "video",
          ext: "mp4",
          url: vidUrl
        });
      }
    }
    if (photos.length > 0) {
      thumbnail = photos[0].url;
    }
    return {
      platform: "pinterest",
      title,
      author,
      thumbnail,
      duration: 0,
      formats,
      photos,
      hasPdfOption: photos.length > 1
    };
  }
  async function scrapePinterest(url, fetchClient) {
    const targetUrl = (url || "").trim();
    if (!targetUrl) {
      throw new Error("Invalid or empty Pinterest URL.");
    }
    let pinId = extractPinId(targetUrl);
    let html = "";
    try {
      const pageHtml = await fetchClient({
        method: "GET",
        url: targetUrl,
        rawText: true,
        headers: {
          "User-Agent": CLIENT_UA,
          Accept: "text/html",
          "Accept-Language": "en-US,en;q=0.9",
          Referer: "https://www.pinterest.com/"
        }
      }, "Pinterest Direct");
      html = typeof pageHtml === "string" ? pageHtml : JSON.stringify(pageHtml);
      if (html && html.length > 200) {
        if (!pinId) {
          pinId = extractPinId(targetUrl, html);
        }
        const parsed = parsePinterestHtml(html, targetUrl);
        if (parsed && (parsed.formats.length > 0 || parsed.photos.length > 0)) {
          return parsed;
        }
      }
    } catch (directErr) {
      console.warn("[Skyc Scraper] Pinterest Direct HTML fetch error:", directErr);
    }
    if (pinId) {
      try {
        const widgetData = await fetchClient({
          method: "GET",
          url: `https://widgets.pinterest.com/v3/pidgets/pins/info/?pin_ids=${pinId}`,
          headers: {
            "User-Agent": CLIENT_UA,
            Accept: "application/json",
            Referer: "https://www.pinterest.com/"
          }
        }, "Pinterest Widget API");
        const pin = widgetData?.data?.[0];
        if (pin && pin.images) {
          const photos = [];
          const formats = [];
          const bestImg = pin.images["564x"] || pin.images["237x"] || pin.images["236x"];
          if (bestImg?.url) {
            const origUrl = bestImg.url.replace(/\/\d+x\//, "/originals/");
            photos.push({
              id: "pin_photo_1",
              label: "Original Resolution Image",
              url: origUrl,
              ext: origUrl.toLowerCase().endsWith(".png") ? "png" : "jpg",
              type: "photo"
            });
          }
          if (pin.videos?.video_list) {
            for (const [k, v] of Object.entries(pin.videos.video_list)) {
              if (isVideoFile(v?.url) && !formats.some((f) => f.url === v.url)) {
                formats.push({
                  id: `pin_video_${k}`,
                  label: `Pinterest Video (${k.replace(/^V_/, "")})`,
                  quality: k.replace(/^V_/, ""),
                  type: "video",
                  ext: "mp4",
                  url: v.url
                });
              }
            }
          }
          if (photos.length > 0 || formats.length > 0) {
            return {
              platform: "pinterest",
              title: pin.description?.trim() || pin.link || "Pinterest Pin",
              author: pin.pinner?.full_name || pin.pinner?.username || "Pinterest Creator",
              thumbnail: photos[0]?.url || "",
              duration: 0,
              formats,
              photos,
              hasPdfOption: photos.length > 1
            };
          }
        }
      } catch (widgetErr) {
        console.warn("[Skyc Scraper] Pinterest Widget API error:", widgetErr);
      }
    }
    try {
      const oembedData = await fetchClient({
        method: "GET",
        url: `https://www.pinterest.com/oembed.json?url=${encodeURIComponent(targetUrl)}`,
        headers: {
          "User-Agent": CLIENT_UA,
          Accept: "application/json",
          Referer: "https://www.pinterest.com/"
        }
      }, "Pinterest oEmbed API");
      if (oembedData?.thumbnail_url) {
        const orig = oembedData.thumbnail_url.replace(/\/\d+x\//, "/originals/");
        return {
          platform: "pinterest",
          title: oembedData.title?.trim() || "Pinterest Pin",
          author: oembedData.author_name || "Pinterest Creator",
          thumbnail: orig,
          duration: 0,
          formats: [],
          photos: [{
            id: "pin_photo_1",
            label: "Original Resolution Image",
            url: orig,
            ext: orig.toLowerCase().endsWith(".png") ? "png" : "jpg",
            type: "photo"
          }],
          hasPdfOption: false
        };
      }
    } catch (oembedErr) {
      console.warn("[Skyc Scraper] Pinterest oEmbed API error:", oembedErr);
    }
    throw new Error("Pinterest media could not be extracted.");
  }

  // src-scrapers/platforms/facebook.js
  var idOf = (url) => url.match(/(?:\/videos\/(?:[^/?#]+\/)*?|\/reel\/|[?&](?:v|video_id)=)(\d{6,})/)?.[1] || "";
  var isWeb2 = (url) => /^https?:\/\//i.test(url || "");
  function describe2(hd, sd, page) {
    const formats = [];
    if (isWeb2(hd)) formats.push({ id: "fb_hd", label: "Facebook Video (HD)", quality: "HD", type: "video", ext: "mp4", url: hd });
    if (isWeb2(sd) && sd !== hd) formats.push({ id: "fb_sd", label: "Facebook Video (SD)", quality: "SD", type: "video", ext: "mp4", url: sd });
    if (!formats.length) return null;
    const headline = metaContent(page, "og:title").split(" | ").filter((part) => part !== "Facebook");
    const caption = metaContent(page, "og:description").split("\n")[0].trim();
    return {
      platform: "facebook",
      title: (caption || headline.at(-1) || "Facebook Video").slice(0, 90),
      author: headline.length > 2 ? headline.at(-1) : "Facebook",
      thumbnail: metaContent(page, "og:image"),
      duration: 0,
      formats,
      photos: []
    };
  }
  async function scrapeFacebook(url, fetchClient) {
    const address = url.replace(/^(https?:\/\/)(?:m|mbasic|web|touch)\.facebook\.com/i, "$1www.facebook.com");
    let html = "";
    let id = idOf(address);
    async function viaPage() {
      html = await fetchPage(fetchClient, address, "Facebook");
      id ||= idOf(metaContent(html, "og:url")) || idOf(attribute(html, /<link[^>]+rel="canonical"[^>]*>/i, "href"));
      if (!id) throw finalError("This Facebook link does not lead to a public video.");
      const video = findInPageData(html, id, (node) => node.id === id && ("browser_native_hd_url" in node || "browser_native_sd_url" in node));
      const media = describe2(video?.browser_native_hd_url, video?.browser_native_sd_url, html);
      if (!media) throw new Error("the page contains no video file");
      return media;
    }
    async function viaEmbedPlayer() {
      const target = id ? `https://www.facebook.com/reel/${id}` : address;
      const player = await fetchPage(
        fetchClient,
        `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(target)}`,
        "Facebook Player"
      );
      const source = (key) => {
        const value = player.match(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`))?.[1];
        return value ? JSON.parse(value) : "";
      };
      const media = describe2(source("hd_src"), source("sd_src"), html);
      if (!media) throw new Error("the video is private, deleted or cannot be embedded");
      return media;
    }
    return firstSuccess([["page", viaPage], ["player", viaEmbedPlayer]], "Facebook");
  }

  // src-scrapers/platforms/threads.js
  var codeOf = (url) => url.match(/\/(?:post|t)\/([A-Za-z0-9_-]+)/)?.[1];
  async function scrapeThreads(url, fetchClient) {
    return withRetry(async () => {
      let code = codeOf(url);
      let html;
      if (code) {
        html = await fetchPage(fetchClient, url, "Threads");
      } else {
        const page = await fetchPageWithUrl(fetchClient, url, "Threads");
        html = page.html;
        code = codeOf(page.url) || codeOf(metaContent(html, "og:url"));
      }
      if (!code) throw finalError("Use the link of a Threads post.");
      const post = findPost(html, code);
      if (!post) throw new Error("Threads did not show this post to visitors. It may be private or deleted.");
      const media = describePost(post, "threads", "Threads Post");
      if (!media) throw finalError("This Threads post has no photo or video.");
      return media;
    }, { label: "Threads" });
  }

  // src-scrapers/platforms/bandcamp.js
  async function scrapeBandcamp(url, fetchClient) {
    return withRetry(async () => {
      const html = await fetchPage(fetchClient, url, "Bandcamp");
      const data = attribute(html, /<[^>]+\sdata-tralbum="[^"]*"[^>]*>/i, "data-tralbum");
      if (!data) throw new Error("Bandcamp did not return a track or album page.");
      const release = JSON.parse(data);
      const tracks = (release.trackinfo || []).filter((track) => /^https?:\/\//i.test(track?.file?.["mp3-128"]));
      if (!tracks.length) throw finalError("This Bandcamp release has no public stream.");
      const single = tracks.length === 1;
      const title = (single ? tracks[0].title : release.current?.title) || "Bandcamp Release";
      return {
        platform: "bandcamp",
        title,
        author: release.artist || "Bandcamp Artist",
        thumbnail: release.art_id ? `https://f4.bcbits.com/img/a${release.art_id}_10.jpg` : "",
        duration: Math.round(tracks[0].duration || 0),
        formats: tracks.map((track, i) => ({
          id: `bandcamp_mp3_${i + 1}`,
          label: single ? "Audio (MP3 128kbps)" : `${track.track_num || i + 1}. ${track.title || "Track"} (MP3 128kbps)`,
          quality: "128kbps",
          type: "audio",
          ext: "mp3",
          url: track.file["mp3-128"],
          ...!single && { title: `${track.track_num || i + 1}. ${track.title || "Track"} - ${title}` }
        })),
        photos: []
      };
    }, { label: "Bandcamp" });
  }

  // src-scrapers/platforms/pixiv.js
  var REFERER = { Referer: "https://www.pixiv.net/" };
  var UGOIRA = 2;
  async function scrapePixiv(url, fetchClient) {
    const id = url.match(/(?:artworks\/|illust_id=|\/i\/)(\d+)/i)?.[1];
    if (!id) throw new Error("Use the link of a Pixiv artwork.");
    const api = `https://www.pixiv.net/ajax/illust/${id}`;
    return withRetry(async () => {
      const art = (await fetchJson(fetchClient, api, "Pixiv", REFERER))?.body;
      if (!art?.title && !art?.urls) throw new Error("Pixiv did not return this artwork.");
      let pages = [{ urls: art.urls }];
      if (art.pageCount > 1) pages = (await fetchJson(fetchClient, `${api}/pages`, "Pixiv", REFERER))?.body || [];
      const links = pages.map((page) => page?.urls?.original || page?.urls?.regular).filter(Boolean);
      if (!links.length) throw finalError("Pixiv shows this artwork only to signed-in users.");
      return {
        platform: "pixiv",
        title: art.title || "Pixiv Artwork",
        author: art.userName || "Pixiv Artist",
        // The regular thumbnails need the same Referer, which an <img> cannot send.
        thumbnail: `https://embed.pixiv.net/artwork.php?illust_id=${id}`,
        duration: 0,
        formats: [],
        photos: links.map((link, i) => ({
          id: `pixiv_p${i + 1}`,
          label: art.illustType === UGOIRA ? "First frame of the animation" : links.length > 1 ? `Page ${i + 1} (Original)` : "Original Full Resolution",
          url: link,
          ext: link.match(/\.([a-z]{3,4})$/i)?.[1].toLowerCase() || "jpg",
          type: "photo",
          headers: REFERER
        }))
      };
    }, { label: "Pixiv" });
  }

  // src-scrapers/platforms/bilibili.js
  var BVID = /(?:\/|bvid=)(BV[a-zA-Z0-9]+)/i;
  var AVID = /\/av(\d+)/i;
  async function videoQuery(input, fetchClient) {
    let bvid = input.href.match(BVID)?.[1];
    const avid = input.href.match(AVID)?.[1];
    if (!bvid && !avid && /(^|\.)b23\.tv$/.test(input.hostname)) {
      const page = await fetchPageWithUrl(fetchClient, input.href, "Bilibili");
      bvid = page.url.match(BVID)?.[1] || page.html.match(/"bvid":"(BV[a-zA-Z0-9]+)"/)?.[1] || page.html.match(BVID)?.[1];
    }
    if (bvid) return { bvid };
    if (avid) return { aid: avid };
    throw finalError("Use the full Bilibili video link with its BV identifier.");
  }
  async function scrapeBilibili(url, fetchClient) {
    return withRetry(async () => {
      const input = new URL(url);
      const headers = { "User-Agent": CLIENT_UA, Referer: "https://www.bilibili.com/" };
      const identity = await videoQuery(input, fetchClient);
      const metadata = await fetchJson(
        fetchClient,
        "https://api.bilibili.com/x/web-interface/view?" + new URLSearchParams(identity),
        "Bilibili",
        headers
      );
      if (metadata?.code) throw finalError("Bilibili does not show this video. It may be deleted, private or limited to some regions.");
      const video = metadata?.data;
      const pageNumber = Number(input.searchParams.get("p") ?? 1);
      const part = video?.pages?.find((page) => page.page === pageNumber);
      const cid = part?.cid ?? (pageNumber === 1 ? video?.cid : null);
      if (!cid) throw new Error("Bilibili did not return the requested video part.");
      const playback = await fetchJson(fetchClient, "https://api.bilibili.com/x/player/playurl?" + new URLSearchParams({
        ...identity.bvid ? { bvid: identity.bvid } : { avid: identity.aid },
        cid,
        qn: "80",
        fnval: "1",
        otype: "json",
        platform: "html5",
        high_quality: "1"
      }), "Bilibili player", headers);
      const stream = playback?.data;
      if (!Array.isArray(stream?.durl) || stream.durl.length !== 1) {
        throw new Error("Bilibili did not provide a single downloadable video.");
      }
      const mediaUrl = stream.durl[0]?.url;
      if (!/^https?:\/\//i.test(mediaUrl)) throw new Error("Invalid Bilibili video link.");
      const path = new URL(mediaUrl).pathname;
      if (stream.format ? !/mp4/i.test(stream.format) : !/\.mp4$/i.test(path)) {
        throw new Error("Bilibili did not return an MP4 stream.");
      }
      const index = stream.accept_quality?.indexOf(stream.quality) ?? -1;
      const quality = stream.accept_description?.[index] || "MP4";
      const title = pageNumber === 1 ? video.title : part.part || video.title;
      return {
        platform: "bilibili",
        title: title || "Bilibili Video",
        author: video.owner?.name || "Bilibili Creator",
        thumbnail: (video.pic || "").replace(/^http:/, "https:"),
        duration: part?.duration || video.duration || 0,
        formats: [{ id: "bili_mp4", label: `Bilibili Video (${quality})`, quality, type: "video", ext: "mp4", url: mediaUrl }],
        photos: []
      };
    }, { label: "Bilibili" });
  }

  // src-scrapers/platforms/douyin.js
  async function viaSharePage(url, fetchClient) {
    const id = url.match(/(?:\/(?:video|note|slides)\/|[?&](?:modal_id|aweme_id)=)(\d+)/)?.[1];
    const page = id ? `https://www.iesdouyin.com/share/video/${id}/` : url;
    const html = await fetchPage(fetchClient, page, "Douyin", { "User-Agent": PHONE_UA });
    const state = html.match(/window\._ROUTER_DATA\s*=\s*(\{[\s\S]*?\})\s*<\/script>/)?.[1];
    if (!state) throw new Error("Douyin did not return the share page.");
    const info = findObject(JSON.parse(state), (node) => Array.isArray(node.item_list));
    const post = info?.item_list[0];
    if (!post) {
      const reason = info?.filter_list?.[0]?.detail_msg;
      if (reason) throw finalError(`Douyin does not show this post: ${reason}`);
      throw new Error("Douyin returned no post data.");
    }
    const photos = (post.images || []).map((image, i) => ({
      id: `photo_${i + 1}`,
      label: `Photo ${i + 1}`,
      url: image?.url_list?.[0],
      ext: "jpg",
      type: "photo"
    })).filter((photo) => photo.url);
    const formats = [];
    const play = photos.length ? "" : post.video?.play_addr?.url_list?.[0];
    if (play) {
      const normalized = play.startsWith("//") ? `https:${play}` : play;
      for (const [ratio, label] of [["1080p", "Video 1080p (No Watermark)"], ["720p", "Video 720p (No Watermark)"]]) {
        const link = new URL(normalized.replace("/playwm/", "/play/"));
        link.searchParams.set("ratio", ratio);
        formats.push({ id: `douyin_${ratio}`, label, quality: ratio, type: "video", ext: "mp4", url: link.href });
      }
    }
    const music = post.music?.play_url?.url_list?.[0];
    if (music) formats.push({ id: "audio_mp3", label: "Original Audio (MP3)", quality: "MP3", type: "audio", ext: "mp3", url: music });
    return {
      platform: "douyin",
      title: post.desc?.trim() || "Douyin Video",
      author: post.author?.nickname || "Douyin User",
      thumbnail: post.video?.cover?.url_list?.[0] || photos[0]?.url || "",
      duration: Math.round((post.video?.duration || 0) / 1e3),
      formats,
      photos
    };
  }
  async function scrapeDouyin(url, fetchClient) {
    return firstSuccess([
      ["douyin", () => viaSharePage(url, fetchClient)],
      ["tikwm", async () => ({ ...await viaTikWM(url, fetchClient), platform: "douyin" })]
    ], "Douyin");
  }

  // src-scrapers/platforms/responseHtml.js
  function responseHtml(response) {
    if (typeof response === "string" && response.trimStart().startsWith("{")) {
      try {
        response = JSON.parse(response);
      } catch {
        return "";
      }
    }
    const html = typeof response === "string" ? response : response?.data;
    return typeof html === "string" ? html.replace(/&amp;|&#38;/g, "&") : "";
  }

  // src-scrapers/platforms/rednote.js
  var isWeb3 = (url) => /^https?:\/\//i.test(url || "");
  var isNote = (node) => Array.isArray(node.imageList) && node.imageList.length > 0 || Boolean(node.video?.media?.stream);
  async function viaSharePage2(url, fetchClient) {
    const html = await fetchPage(fetchClient, url, "RedNote", { "User-Agent": PHONE_UA });
    const state = html.match(/__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/)?.[1];
    const data = state && JSON.parse(state.replace(/([:[,]\s*)undefined(?=\s*[,}\]])/g, "$1null"));
    const note = findObject(data, isNote);
    if (!note) {
      throw finalError("RedNote did not show this note. Copy a fresh link with the Share button, because older links expire.");
    }
    const streams = note.video?.media?.stream || {};
    const videos = ["h264", "h265", "av1", "h266"].flatMap((codec) => streams[codec] || []).map((stream) => ({ ...stream, url: [stream.masterUrl, ...stream.backupUrls || []].find(isWeb3) })).filter((stream) => stream.url);
    const best = videos[0];
    const images = (note.imageList || []).map((image) => [image.urlDefault, image.url, image.infoList?.at(-1)?.url, image.urlPre].find(isWeb3)).filter(Boolean);
    const secure = (link) => link.replace(/^http:/, "https:");
    return {
      platform: "rednote",
      title: note.title || note.desc?.split("\n")[0].slice(0, 90) || "RedNote Note",
      author: note.user?.nickname || note.user?.nickName || "RedNote Creator",
      thumbnail: images[0] ? secure(images[0]) : "",
      duration: Math.round((best?.duration || 0) / 1e3),
      formats: best ? [{
        id: "rednote_video",
        label: "RedNote Video (MP4)",
        quality: best.height ? `${Math.min(best.width, best.height)}p` : "Original",
        type: "video",
        ext: "mp4",
        url: secure(best.url)
      }] : [],
      // For video notes the only image is the cover.
      photos: best ? [] : images.map((image, i) => ({
        id: `rednote_p${i + 1}`,
        label: `Photo ${i + 1}`,
        url: secure(image),
        ext: "jpg",
        type: "photo"
      }))
    };
  }
  async function viaDlPanda(url, fetchClient) {
    const html = responseHtml(await fetchClient({
      method: "POST",
      rawText: true,
      url: "https://dlpanda.com/id/rednote",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: "https://dlpanda.com/" },
      data: { url }
    }, "DLPandaRedNote"));
    const video = html.match(/href="([^"]*(?:sns-video|\.mp4)[^"]*)"/i)?.[1];
    const images = [...html.matchAll(/<img[^>]+src="([^">]+(?:sns-webpic|ci\.xiaohongshu\.com)[^">]*)"/gi)].map((match) => match[1]);
    if (!video && !images.length) throw new Error("DLPanda returned no media.");
    return {
      platform: "rednote",
      title: "RedNote Note",
      author: "RedNote Creator",
      thumbnail: images[0] || "",
      duration: 0,
      formats: video ? [{ id: "rednote_video", label: "RedNote Video (MP4)", quality: "Original", type: "video", ext: "mp4", url: video }] : [],
      photos: video ? [] : images.map((image, i) => ({ id: `rednote_p${i + 1}`, label: `Photo ${i + 1}`, url: image, ext: "jpg", type: "photo" }))
    };
  }
  async function scrapeRedNote(url, fetchClient) {
    let expired;
    return firstSuccess([
      ["rednote", async () => {
        try {
          return await viaSharePage2(url, fetchClient);
        } catch (err) {
          if (!err.final) throw err;
          expired = err;
          return null;
        }
      }],
      ["dlpanda", () => viaDlPanda(url, fetchClient)]
    ], "RedNote").catch((err) => {
      throw expired || err;
    });
  }

  // src-scrapers/platforms/reddit.js
  var POST_PATH2 = /\/((?:r|u|user)\/[^/?#]+)\/comments\/([a-z0-9]+)/i;
  async function postPath(url, fetchClient) {
    let match = url.match(POST_PATH2);
    if (!match) {
      const page = await fetchPageWithUrl(fetchClient, url, "Reddit");
      match = page.url.match(POST_PATH2);
    }
    if (!match) throw finalError("Open this Reddit link in a browser, then copy the full address with /comments/ in it.");
    return `${match[1].replace(/^u\//i, "user/")}/comments/${match[2]}`;
  }
  function originalImage(link) {
    const url = new URL(link);
    const name = url.pathname.match(/([a-z0-9]+\.(?:png|jpe?g|gif|webp))$/i)?.[1];
    return url.hostname === "preview.redd.it" && name ? `https://i.redd.it/${name}` : url.href;
  }
  async function scrapeReddit(url, fetchClient) {
    return withRetry(async () => {
      const path = await postPath(url, fetchClient);
      const html = await fetchPage(fetchClient, `https://embed.reddit.com/${path}/?embed=true`, "Reddit");
      const title = textOf(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
      if (!title) throw finalError("Reddit does not show this post. It may be private, deleted or from a restricted community.");
      const player = /<shreddit-player[^>]*>/i;
      const packaged = attribute(html, player, "packaged-media-json");
      const files = (packaged ? JSON.parse(packaged).playbackMp4s?.permutations || [] : []).map((item) => item.source).filter((source) => /^https?:\/\//i.test(source?.url)).sort((a, b) => (b.bitrateBps || 0) - (a.bitrateBps || 0));
      const gallery = html.match(/<gallery-carousel[\s\S]*?<\/gallery-carousel>/i)?.[0] || "";
      const pictures = [...gallery.matchAll(/<img[^>]*>/gi)].map((match) => attribute(match[0], /<img[^>]*>/i, "src"));
      if (!files.length && !pictures.length) {
        const single = html.match(/https:\/\/(?:i|preview)\.redd\.it\/[^"'\s)]+\.(?:png|jpe?g|gif|webp)[^"'\s)]*/i)?.[0];
        if (single) pictures.push(decodeEntities(single));
      }
      const images = [...new Set(pictures.filter((link) => /^https:\/\/(?:i|preview)\.redd\.it\//i.test(link)).map(originalImage))];
      if (!files.length && !images.length) throw finalError("This Reddit post has no photo or video hosted by Reddit.");
      const author = html.match(/reddit\.com\/user\/([\w-]+)/)?.[1];
      return {
        platform: "reddit",
        title,
        author: `${author ? `u/${author} in ` : ""}${path.split("/comments/")[0].replace(/^user\//, "u/")}`,
        thumbnail: attribute(html, player, "poster") || images[0] || "",
        duration: Math.round(packaged ? JSON.parse(packaged).playbackMp4s?.duration || 0 : 0),
        formats: files.map((file, i) => {
          const { width = 0, height = 0 } = file.dimensions || {};
          const quality = height ? `${height}p` : i === 0 ? "Best" : "Lower quality";
          return { id: `reddit_video_${i + 1}`, label: `Reddit Video (${width && height ? `${width}x${height}` : quality})`, quality, type: "video", ext: "mp4", url: file.url };
        }),
        photos: images.map((image, i) => ({
          id: `reddit_p${i + 1}`,
          label: images.length > 1 ? `Photo ${i + 1}` : "Full Resolution Image",
          url: image,
          ext: image.match(/\.(png|jpe?g|gif|webp)(?:\?|$)/i)?.[1].toLowerCase() || "jpg",
          type: "photo"
        }))
      };
    }, { label: "Reddit" });
  }

  // src-scrapers/platforms/terabox.js
  var TYPES = {
    video: ["mp4", "mkv", "mov", "webm", "avi", "m4v", "3gp", "ts", "flv"],
    audio: ["mp3", "m4a", "flac", "wav", "ogg", "opus", "aac"],
    photo: ["jpg", "jpeg", "png", "gif", "webp", "heic", "avif"]
  };
  var EXECUTABLE_EXTS = /* @__PURE__ */ new Set(["exe", "msi", "bat", "cmd", "ps1", "vbs", "js", "jse", "scr", "apk", "sh", "jar", "dll", "com"]);
  async function scrapeTeraBox(url, fetchClient) {
    return firstSuccess([["sechno", async () => {
      const res = await fetchClient({
        method: "POST",
        url: "https://sechno.com/api/terabox",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": CLIENT_UA,
          Origin: "https://sechno.com",
          Referer: "https://sechno.com/tools/terabox-downloader"
        },
        data: { url }
      }, "TeraBox");
      const files = (res?.files || []).filter((file) => !file.isDir && /^https?:\/\//i.test(file.downloadUrl));
      if (!files.length) throw new Error(res?.message || res?.error || "the share is empty, private or expired");
      const options = files.map((file, i) => {
        const name = String(file.filename || res.title || "TeraBox File");
        const ext = name.match(/\.([a-z0-9]{1,5})$/i)?.[1].toLowerCase() || "bin";
        const type = Object.keys(TYPES).find((kind) => TYPES[kind].includes(ext)) || "file";
        const isExecutable = EXECUTABLE_EXTS.has(ext);
        const baseLabel = `${files.length > 1 ? name : "Original File"}${file.sizeFormatted ? ` (${file.sizeFormatted})` : ""}`;
        return {
          id: `terabox_${i + 1}`,
          label: isExecutable ? `${baseLabel} [Executable \u2014 verify before opening]` : baseLabel,
          quality: "Original",
          type,
          ext,
          url: file.downloadUrl,
          title: name.replace(/\.[a-z0-9]{1,5}$/i, ""),
          ...isExecutable && { warning: "Executable file \u2014 verify source before opening." }
        };
      });
      return {
        platform: "terabox",
        title: options.length > 1 && res.title ? res.title : options[0].title,
        author: "TeraBox Shared File",
        thumbnail: files[0].thumbUrl || "",
        duration: 0,
        formats: options,
        photos: []
      };
    }]], "TeraBox");
  }

  // src-scrapers/index.js
  var SCRAPER_VERSION = 4;
  var PLATFORM_REGISTRY = {
    tiktok: scrapeTikTok,
    douyin: scrapeDouyin,
    instagram: scrapeInstagram,
    youtube: scrapeYouTube,
    twitter: scrapeTwitter,
    spotify: scrapeSpotify,
    applemusic: scrapeAppleMusic,
    pinterest: scrapePinterest,
    facebook: scrapeFacebook,
    threads: scrapeThreads,
    bandcamp: scrapeBandcamp,
    pixiv: scrapePixiv,
    bilibili: scrapeBilibili,
    rednote: scrapeRedNote,
    reddit: scrapeReddit,
    terabox: scrapeTeraBox
  };
  async function extractMedia(url, fetchClient) {
    if (!url || typeof url !== "string") {
      throw new Error("Invalid or empty URL provided.");
    }
    const platform = detectPlatform(url);
    const handler = PLATFORM_REGISTRY[platform];
    if (!handler) {
      throw new Error(`Platform '${platform}' is not supported yet.`);
    }
    const media = await handler(url, fetchClient);
    const usable = (option) => typeof option?.url === "string" && option.url.trim().length > 0;
    const formats = (media.formats || []).filter(usable);
    const photos = (media.photos || []).filter(usable);
    if (!formats.length && !photos.length) {
      throw new Error("No downloadable media found. Check that the post is public and contains media.");
    }
    return {
      ...media,
      formats,
      photos: photos.length > 1 ? photos.map((photo, i) => ({ title: numberedTitle(media.title, i + 1), ...photo })) : photos,
      hasPdfOption: photos.length > 1
    };
  }
  function needsResolving(url) {
    return typeof url === "string" && url.startsWith("youtube_resolve:");
  }
  async function resolveMedia(url, fetchClient, options) {
    return needsResolving(url) ? resolveYouTube(url, fetchClient, options) : url;
  }
  return __toCommonJS(index_exports);
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = __SkycScraperEngine; }
if (typeof window !== 'undefined') { window.__SkycScraperEngine = __SkycScraperEngine; }
if (typeof globalThis !== 'undefined') { globalThis.__SkycScraperEngine = __SkycScraperEngine; }

