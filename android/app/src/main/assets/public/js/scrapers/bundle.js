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
    PLATFORM_REGISTRY: () => PLATFORM_REGISTRY,
    SCRAPER_VERSION: () => SCRAPER_VERSION,
    detectPlatform: () => detectPlatform,
    extractMedia: () => extractMedia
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
    if (matches("tiktok.com") || matches("douyin.com")) {
      return matches("douyin.com") ? "douyin" : "tiktok";
    }
    if (matches("instagram.com")) return "instagram";
    if (matches("youtube.com") || matches("youtu.be")) return "youtube";
    if (matches("twitter.com") || matches("x.com")) return "twitter";
    if (matches("spotify.com")) return "spotify";
    if (matches("music.apple.com")) return "applemusic";
    if (matches("pinterest.com") || matches("pin.it")) return "pinterest";
    if (matches("facebook.com") || matches("fb.watch")) return "facebook";
    if (matches("threads.net")) return "threads";
    if (matches("bandcamp.com")) return "bandcamp";
    if (matches("pixiv.net")) return "pixiv";
    if (matches("bilibili.com") || matches("b23.tv")) return "bilibili";
    if (matches("xiaohongshu.com") || matches("xhslink.com")) return "rednote";
    if (matches("reddit.com") || matches("redd.it")) return "reddit";
    if (matches("terabox.com") || matches("1024tera.com")) return "terabox";
    return "generic";
  }

  // src-scrapers/lib/tokenHost.js
  var ENTRY = {
    instagram: { page: "https://fastdl.to/en", origin: "https://fastdl.to", vt: "reel" },
    tiktok: { page: "https://tikfast.app/en", origin: "https://tikfast.app", vt: "tt" }
  };
  var tokenCache = /* @__PURE__ */ new Map();
  function decodeEntities(s) {
    return String(s || "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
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
    if (cached && Date.now() - cached.at < 8 * 60 * 1e3) return cached;
    const res = await fetchClient(
      {
        url: cfg.page,
        method: "GET",
        headers: { Accept: "text/html,application/xhtml+xml" },
        expectHtml: true,
        rawText: true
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
  async function searchTokenHost(fetchClient, kind, url) {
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
      k_token: token
    }).toString();
    const res = await fetchClient(
      {
        url: `${cfg.origin}/api/ajaxSearch`,
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
          Origin: cfg.origin,
          Referer: `${cfg.origin}/en`
        },
        data: body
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
    const seen = /* @__PURE__ */ new Set();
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
          type: "photo"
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
        url: href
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
      hasPdfOption: photos.length > 1
    };
  }

  // src-scrapers/lib/retry.js
  var RETRYABLE = /(429|too many requests|rate limit|503|502|timed out|ECONNRESET|fetch failed)/i;
  function isRetryableError(err) {
    const text = `${err?.message || err || ""} ${err?.status || ""} ${err?.statusCode || ""}`;
    return RETRYABLE.test(text);
  }
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function withRetry(fn, { attempts = 3, baseDelay = 700, label = "request" } = {}) {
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
  async function firstSuccess(resolvers, label = "extraction") {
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

  // src-scrapers/platforms/tiktok.js
  var CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
  var absolute = (base, p) => !p ? "" : p.startsWith("http") ? p : `${base}${p}`;
  async function viaTikFast(url, fetchClient) {
    const data = await searchTokenHost(fetchClient, "tiktok", url);
    if (data.formats.length || data.photos.length) return data;
    throw new Error("TikFast returned an empty media list.");
  }
  async function viaTikWM(url, fetchClient) {
    const res = await fetchClient(
      {
        method: "POST",
        url: "https://www.tikwm.com/api/",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": CHROME_UA,
          Referer: "https://www.tikwm.com/",
          Origin: "https://www.tikwm.com"
        },
        data: { url, count: 12, cursor: 0, web: 1, hd: 1 }
      },
      "TikWM"
    );
    const d = res?.data;
    if (!d || res?.code !== 0) throw new Error(res?.msg || "TikWM rejected the link.");
    const base = "https://www.tikwm.com";
    const formats = [];
    const hd = absolute(base, d.hdplay);
    const sd = absolute(base, d.play);
    if (hd) {
      formats.push({ id: "hd_nowm", label: "HD Video (No Watermark)", quality: "1080p", type: "video", ext: "mp4", url: hd });
    }
    if (sd && sd !== hd) {
      formats.push({ id: "sd_nowm", label: "Video (No Watermark)", quality: "720p", type: "video", ext: "mp4", url: sd });
    }
    const music = absolute(base, d.music);
    if (music) {
      formats.push({ id: "audio_mp3", label: "Original Audio (MP3)", quality: "Audio 128kbps", type: "audio", ext: "mp3", url: music });
    }
    const photos = Array.isArray(d.images) ? d.images.map((u, i) => ({ id: `photo_${i + 1}`, label: `Photo ${i + 1}`, url: u, ext: "jpg", type: "photo" })) : [];
    if (!formats.length && !photos.length) throw new Error("TikWM returned no media.");
    return {
      platform: "tiktok",
      title: d.title || "TikTok Media",
      author: d.author?.nickname || d.author?.unique_id || "TikTok User",
      authorAvatar: d.author?.avatar || "",
      thumbnail: absolute(base, d.cover) || photos[0]?.url || "",
      duration: d.duration || 0,
      formats,
      photos,
      hasPdfOption: photos.length > 1
    };
  }
  async function viaSsstik(url, fetchClient) {
    const res = await fetchClient(
      {
        method: "POST",
        url: "https://ssstik.io/abc?url=dl",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": CHROME_UA,
          Referer: "https://ssstik.io/en",
          Origin: "https://ssstik.io"
        },
        data: { id: url, locale: "en", tt: "bXNj" },
        expectHtml: true,
        rawText: true
      },
      "Ssstik"
    );
    const html = typeof res === "string" ? res : "";
    const links = [...html.matchAll(/href="(https:\/\/[^"]*(?:tikcdn|snapcdn)[^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (!links.length) throw new Error("Ssstik returned no download links.");
    const formats = links.map((u, i) => ({
      id: `ssstik_${i + 1}`,
      label: i === 0 ? "Video (No Watermark)" : `Video ${i + 1}`,
      quality: "HD",
      type: "video",
      ext: "mp4",
      url: u
    }));
    return {
      platform: "tiktok",
      title: "TikTok Video",
      author: "TikTok User",
      thumbnail: "",
      duration: 0,
      formats,
      photos: [],
      hasPdfOption: false
    };
  }
  async function scrapeTikTok(url, fetchClient) {
    return firstSuccess(
      [
        ["tikfast", () => viaTikFast(url, fetchClient)],
        ["tikwm", () => viaTikWM(url, fetchClient)],
        ["ssstik", () => viaSsstik(url, fetchClient)]
      ],
      "TikTok"
    );
  }

  // src-scrapers/platforms/instagram.js
  var UA_MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
  function shortcodeOf(url) {
    const m = String(url).match(/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
    return m ? m[1] : "";
  }
  function decodeEntities2(s) {
    return String(s || "").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));
  }
  async function viaFastDl(url, fetchClient) {
    const data = await searchTokenHost(fetchClient, "instagram", url);
    if (data.formats.length || data.photos.length) return data;
    throw new Error("FastDL returned an empty media list.");
  }
  async function viaEmbed(url, fetchClient) {
    const code = shortcodeOf(url);
    if (!code) throw new Error("Not an Instagram post URL.");
    const res = await fetchClient(
      {
        url: `https://www.instagram.com/p/${code}/embed/captioned/`,
        method: "GET",
        headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": UA_MOBILE },
        expectHtml: true,
        rawText: true
      },
      "Instagram Embed"
    );
    const html = typeof res === "string" ? res : res?.data || "";
    if (!html || html.length < 2e3) throw new Error("Instagram embed page came back empty.");
    const stripped = decodeEntities2(html.replace(/\\\//g, "/"));
    const caption = decodeEntities2(
      (stripped.match(/"(?:edge_media_to_caption|accessibility_caption)"[\s\S]{0,400}?"text":"([\s\S]*?)"/) || [])[1] || ""
    ).replace(/\\n/g, " ").trim();
    const images = [];
    for (const m of stripped.matchAll(/https:\/\/[a-z0-9.-]*cdninstagram\.com\/v\/[^"'\s\\]+\.(?:jpg|jpeg|webp)/gi)) {
      const u = m[0].replace(/&amp;/g, "&");
      if (images.includes(u)) continue;
      if (/s150x150|s240x240|s320x320/.test(u)) continue;
      images.push(u);
    }
    const videos = [];
    for (const m of stripped.matchAll(/https:\/\/[a-z0-9.-]*(?:cdninstagram|fbcdn)\.(?:com|net)\/v\/[^"'\s\\]+\.mp4[^"'\s\\]*/gi)) {
      const u = m[0].replace(/&amp;/g, "&");
      if (!videos.includes(u)) videos.push(u);
    }
    if (!images.length && !videos.length) throw new Error("No media found in the Instagram embed page.");
    const formats = videos.map((u, i) => ({
      id: `ig_video_${i + 1}`,
      label: `Instagram Video ${i + 1}`,
      quality: "HD",
      type: "video",
      ext: "mp4",
      url: u
    }));
    const photos = images.map((u, i) => ({
      id: `ig_photo_${i + 1}`,
      label: `Photo ${i + 1}`,
      url: u,
      ext: "jpg",
      type: "photo"
    }));
    return {
      platform: "instagram",
      title: caption.slice(0, 90) || "Instagram Media",
      author: "Instagram Creator",
      thumbnail: photos[0]?.url || "",
      duration: 0,
      formats,
      photos,
      hasPdfOption: photos.length > 1
    };
  }
  async function viaOEmbed(url, fetchClient) {
    const res = await fetchClient(
      {
        url: `https://www.instagram.com/api/v1/oembed/?url=${encodeURIComponent(url)}`,
        method: "GET",
        headers: { "x-ig-app-id": "936619743392459" }
      },
      "Instagram oEmbed"
    );
    const data = typeof res === "string" ? JSON.parse(res) : res;
    if (!data?.thumbnail_url) throw new Error("oEmbed gave no thumbnail.");
    return {
      platform: "instagram",
      title: String(data.title || "Instagram Media").slice(0, 90),
      author: data.author_name ? `@${data.author_name}` : "Instagram Creator",
      thumbnail: data.thumbnail_url,
      duration: 0,
      formats: [
        {
          id: "ig_preview",
          label: "Preview Image (post media blocked)",
          quality: "Preview",
          type: "photo",
          ext: "jpg",
          url: data.thumbnail_url
        }
      ],
      photos: [
        { id: "ig_photo_1", label: "Preview Image", url: data.thumbnail_url, ext: "jpg", type: "photo" }
      ],
      hasPdfOption: false,
      partial: true
    };
  }
  async function scrapeInstagram(url, fetchClient) {
    return firstSuccess(
      [
        ["fastdl", () => viaFastDl(url, fetchClient)],
        ["embed", () => viaEmbed(url, fetchClient)],
        ["oembed", () => viaOEmbed(url, fetchClient)]
      ],
      "Instagram"
    );
  }

  // src-scrapers/platforms/youtube.js
  async function scrapeYouTube(url, fetchClient) {
    const idMatch = url.match(
      /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|shorts\/|live\/))([a-zA-Z0-9_-]{11})/i
    );
    const videoId = idMatch ? idMatch[1] : null;
    if (!videoId) {
      throw new Error("Invalid YouTube URL. Please provide a standard YouTube video, shorts, or live link.");
    }
    let title = "YouTube Video";
    let author = "YouTube Creator";
    let thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    let duration = 0;
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
      const oembedData = await fetchClient({
        method: "GET",
        url: oembedUrl,
        headers: {
          Accept: "application/json"
        }
      }, "YouTube OEmbed");
      if (oembedData && typeof oembedData === "object") {
        if (oembedData.title) title = oembedData.title;
        if (oembedData.author_name) author = oembedData.author_name;
        if (oembedData.thumbnail_url) thumbnail = oembedData.thumbnail_url;
      }
    } catch (oembedErr) {
      console.warn("[Skyc YouTube] OEmbed metadata lookup note:", oembedErr?.message || oembedErr);
    }
    let customCobaltUrl = null;
    if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
      try {
        customCobaltUrl = localStorage.getItem("skyc_cobalt_instance");
      } catch (_) {
      }
    }
    if (customCobaltUrl && customCobaltUrl.startsWith("http")) {
      try {
        const cobaltEndpoint = customCobaltUrl.endsWith("/") ? customCobaltUrl : `${customCobaltUrl}/`;
        const cobaltRes = await fetchClient({
          method: "POST",
          url: cobaltEndpoint,
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json"
          },
          data: {
            url: `https://www.youtube.com/watch?v=${videoId}`,
            videoQuality: "1080",
            downloadMode: "auto"
          }
        }, "Custom Cobalt");
        if (cobaltRes && (cobaltRes.url || cobaltRes.status === "tunnel" || cobaltRes.status === "redirect")) {
          const streamUrl = cobaltRes.url;
          return {
            platform: "youtube",
            title: cobaltRes.filename || title,
            author,
            thumbnail,
            duration,
            formats: [
              {
                id: "yt_1080p_cobalt",
                label: "Video (1080p Full HD)",
                quality: "1080p",
                type: "video",
                ext: "mp4",
                url: streamUrl
              },
              {
                id: "yt_mp3_resolve",
                label: "Audio Only (MP3 320kbps)",
                quality: "320kbps",
                type: "audio",
                ext: "mp3",
                url: `youtube_resolve:mp3:${videoId}`
              }
            ],
            photos: [],
            hasPdfOption: false
          };
        }
      } catch (cobaltErr) {
        console.warn("[Skyc YouTube] Custom Cobalt instance failed, using default multi-tiered resolvers:", cobaltErr);
      }
    }
    return {
      platform: "youtube",
      title,
      author,
      thumbnail,
      duration,
      formats: [
        {
          id: "yt_720p",
          label: "Video (720p HD MP4)",
          quality: "720p",
          type: "video",
          ext: "mp4",
          url: `youtube_resolve:mp4:${videoId}`
        },
        {
          id: "yt_360p",
          label: "Video (360p SD MP4)",
          quality: "360p",
          type: "video",
          ext: "mp4",
          url: `youtube_resolve:360p:${videoId}`
        },
        {
          id: "yt_mp3",
          label: "Audio Only (MP3 320kbps)",
          quality: "320kbps",
          type: "audio",
          ext: "mp3",
          url: `youtube_resolve:mp3:${videoId}`
        },
        {
          id: "yt_1080p",
          label: "Video (1080p Full HD)",
          quality: "1080p",
          type: "video",
          ext: "mp4",
          url: `youtube_resolve:1080p:${videoId}`
        }
      ],
      photos: [],
      hasPdfOption: false
    };
  }

  // src-scrapers/platforms/twitter.js
  async function scrapeTwitter(url, fetchClient) {
    const tweetIdMatch = url.match(/(?:status|statuses)\/(\d+)/i);
    const tweetId = tweetIdMatch ? tweetIdMatch[1] : null;
    if (tweetId) {
      try {
        const res = await fetchClient({
          method: "GET",
          url: `https://api.fxtwitter.com/status/${tweetId}`,
          headers: { Accept: "application/json" }
        }, "FxTwitter");
        if (res?.tweet) {
          const t = res.tweet;
          const formats = [];
          const photos = [];
          if (t.media?.videos && t.media.videos.length > 0) {
            t.media.videos.forEach((v, idx) => {
              formats.push({
                id: `twitter_video_${idx + 1}`,
                label: `Video (HD)`,
                quality: "High Quality",
                type: "video",
                ext: "mp4",
                url: v.url
              });
            });
          }
          if (t.media?.photos && t.media.photos.length > 0) {
            t.media.photos.forEach((p, idx) => {
              photos.push({
                id: `twitter_photo_${idx + 1}`,
                label: `Photo ${idx + 1}`,
                url: p.url,
                ext: "jpg",
                type: "photo"
              });
            });
          }
          return {
            platform: "twitter",
            title: t.text || "X / Twitter Post",
            author: `${t.author?.name || "Twitter User"} (@${t.author?.screen_name || ""})`,
            authorAvatar: t.author?.avatar_url || "",
            thumbnail: photos[0]?.url || "",
            duration: 0,
            formats,
            photos,
            hasPdfOption: photos.length > 1
          };
        }
      } catch (err) {
        console.warn("[Skyc Scraper] FxTwitter failed, trying fallback:", err);
      }
    }
    const res2 = await fetchClient({
      method: "GET",
      url: `https://twitsave.com/info?url=${encodeURIComponent(url)}`,
      headers: { Referer: "https://twitsave.com/" }
    }, "Twitsave");
    const html = typeof res2 === "string" ? res2 : JSON.stringify(res2);
    const match = html.match(/href="([^"]*(?:video\.twimg\.com|twitsave\.com\/download)[^"]*)"/i);
    if (match) {
      return {
        platform: "twitter",
        title: "X / Twitter Video",
        author: "Twitter User",
        thumbnail: "",
        duration: 0,
        formats: [
          {
            id: "tw_video",
            label: "Twitter Video (MP4)",
            quality: "HD",
            type: "video",
            ext: "mp4",
            url: match[1]
          }
        ],
        photos: [],
        hasPdfOption: false
      };
    }
    throw new Error("X / Twitter media could not be extracted.");
  }

  // src-scrapers/platforms/spotify.js
  async function scrapeSpotify(url, fetchClient) {
    const trackIdMatch = url.match(/track\/([a-zA-Z0-9]+)/i);
    const trackId = trackIdMatch ? trackIdMatch[1] : null;
    let title = "Spotify Track";
    let author = "Spotify Artist";
    let thumbnail = "";
    try {
      const oembedRes = await fetchClient({
        method: "GET",
        url: `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
        headers: {
          Accept: "application/json"
        }
      }, "SpotifyOEmbed");
      if (oembedRes && oembedRes.title) {
        title = oembedRes.title;
        if (oembedRes.thumbnail_url) thumbnail = oembedRes.thumbnail_url;
        if (oembedRes.title.includes(" - song and lyrics by ")) {
          const parts = oembedRes.title.split(" - song and lyrics by ");
          title = parts[0].trim();
          author = parts[1].trim();
        }
      }
    } catch (_) {
    }
    try {
      const res = await fetchClient({
        method: "POST",
        url: "https://api.spotifydown.com/download",
        headers: {
          "Content-Type": "application/json",
          Referer: "https://spotifydown.com/"
        },
        data: { link: url }
      }, "SpotifyDown");
      if (res?.success && res?.link) {
        const trackTitle = res.metadata?.title || title;
        const trackAuthor = res.metadata?.artists || author;
        const trackCover = res.metadata?.cover || thumbnail;
        return {
          platform: "spotify",
          title: trackTitle,
          author: trackAuthor,
          thumbnail: trackCover,
          duration: 0,
          formats: [
            {
              id: "spotify_flac_lossless",
              label: `Lossless FLAC \u2022 ${trackTitle} \u2014 ${trackAuthor}`,
              quality: "Lossless FLAC",
              type: "audio",
              ext: "flac",
              title: trackTitle,
              author: trackAuthor,
              url: trackId ? `spotiflac_resolve:${trackId}` : `spotiflac_resolve:${encodeURIComponent(url)}`
            },
            {
              id: "spotify_mp3_320",
              label: `Audio MP3 320kbps \u2022 ${trackTitle} \u2014 ${trackAuthor}`,
              quality: "320kbps",
              type: "audio",
              ext: "mp3",
              title: trackTitle,
              author: trackAuthor,
              url: res.link
            }
          ],
          photos: [],
          hasPdfOption: false
        };
      }
    } catch (err) {
      console.warn("[Skyc Scraper] SpotifyDown failed, trying fallback:", err);
    }
    if (trackId) {
      return {
        platform: "spotify",
        title,
        author,
        thumbnail,
        duration: 0,
        formats: [
          {
            id: "spotify_flac_lossless",
            label: `Lossless FLAC \u2022 ${title} \u2014 ${author}`,
            quality: "Lossless FLAC",
            type: "audio",
            ext: "flac",
            title,
            author,
            url: `spotiflac_resolve:${trackId}`
          },
          {
            id: "spot_audio",
            label: `Spotify Audio MP3 \u2022 ${title} \u2014 ${author}`,
            quality: "320kbps",
            type: "audio",
            ext: "mp3",
            title,
            author,
            url: `spotidown_resolve:${trackId}`
          }
        ],
        photos: [],
        hasPdfOption: false
      };
    }
    throw new Error("Spotify track could not be resolved.");
  }

  // src-scrapers/platforms/applemusic.js
  async function scrapeAppleMusic(url, fetchClient) {
    try {
      const res = await fetchClient({
        method: "POST",
        url: "https://aplmate.com/action/track",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: "https://aplmate.com/"
        },
        data: { url }
      }, "Aplmate");
      const html = typeof res === "string" ? res : res?.data || JSON.stringify(res);
      const titleMatch = html.match(/class="song-title"[^>]*>([^<]+)<\//i);
      const artistMatch = html.match(/class="artist-name"[^>]*>([^<]+)<\//i);
      const coverMatch = html.match(/<img[^>]+src="([^">]+apple[^">]*)"/i);
      return {
        platform: "applemusic",
        title: titleMatch ? titleMatch[1].trim() : "Apple Music Track",
        author: artistMatch ? artistMatch[1].trim() : "Apple Music Artist",
        thumbnail: coverMatch ? coverMatch[1] : "",
        duration: 0,
        formats: [
          {
            id: "apple_music_mp3",
            label: "Apple Music Track (MP3)",
            quality: "320kbps",
            type: "audio",
            ext: "mp3",
            url: `applemusic_resolve:${encodeURIComponent(url)}`
          }
        ],
        photos: [],
        hasPdfOption: false
      };
    } catch (err) {
      console.warn("[Skyc Scraper] Apple Music resolver error:", err);
    }
    throw new Error("Apple Music track could not be resolved.");
  }

  // src-scrapers/platforms/pinterest.js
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
        if (ld.video) {
          const vidUrl = typeof ld.video === "string" ? ld.video : ld.video.contentUrl || ld.video.embedUrl;
          if (vidUrl && !formats.some((f) => f.url === vidUrl)) {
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
          if (!obj || depth > 8 || typeof obj !== "object") return;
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
                if (v?.url && !formats.some((f) => f.url === v.url)) {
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
        findPins2(data);
      } catch (_) {
      }
    }
    if (title === "Pinterest Pin") {
      const ogTitle = html.match(/<meta [^>]*property="og:title"[^>]*content="([^"]+)"/i) || html.match(/<title>([^<]+)<\/title>/i);
      if (ogTitle) {
        title = ogTitle[1].replace(/\s*\|\s*Pinterest$/i, "").trim();
      }
    }
    const ogVideo = html.match(/<meta [^>]*property="og:video(?::secure_url)?"[^>]*content="([^"]+)"/i);
    if (ogVideo && !formats.some((f) => f.url === ogVideo[1])) {
      formats.push({
        id: "pin_video_og",
        label: "Pinterest Video (MP4)",
        quality: "HD 720p",
        type: "video",
        ext: "mp4",
        url: ogVideo[1]
      });
    }
    const origMatches = [...html.matchAll(/https:\/\/i\.pinimg\.com\/originals\/[a-zA-Z0-9_\-\/]+\.(?:jpg|png|webp)/gi)].map((m) => m[0]);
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
    const vidMatches = [...html.matchAll(/https:\/\/v\.pinimg\.com\/videos\/[a-zA-Z0-9_\-\/]+\.mp4/gi)].map((m) => m[0]);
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
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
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
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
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
              if (v?.url && !formats.some((f) => f.url === v.url)) {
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
    try {
      const res = await fetchClient({
        method: "POST",
        url: "https://pindown.app/api/action",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: "https://pindown.app/"
        },
        data: { url: targetUrl }
      }, "PinDown");
      const htmlRes = typeof res === "string" ? res : res?.data || JSON.stringify(res);
      const formats = [];
      const photos = [];
      const videoMatch = htmlRes.match(/href="([^"]*(?:v\.pinimg\.com|\.mp4)[^"]*)"/i);
      if (videoMatch) {
        formats.push({
          id: "pin_video",
          label: "Pinterest Video (MP4)",
          quality: "HD 720p",
          type: "video",
          ext: "mp4",
          url: videoMatch[1]
        });
      }
      const imgMatch = htmlRes.match(/href="([^"]*(?:i\.pinimg\.com\/originals|\.jpg)[^"]*)"/i);
      if (imgMatch) {
        photos.push({
          id: "pin_photo_1",
          label: "Original Resolution Image",
          url: imgMatch[1],
          ext: "jpg",
          type: "photo"
        });
      }
      if (formats.length > 0 || photos.length > 0) {
        return {
          platform: "pinterest",
          title: "Pinterest Pin",
          author: "Pinterest Creator",
          thumbnail: photos[0]?.url || "",
          duration: 0,
          formats,
          photos,
          hasPdfOption: photos.length > 1
        };
      }
    } catch (pindownErr) {
      console.warn("[Skyc Scraper] PinDown fallback error:", pindownErr);
    }
    throw new Error("Pinterest media could not be extracted.");
  }

  // src-scrapers/platforms/facebook.js
  async function scrapeFacebook(url, fetchClient) {
    try {
      const res = await fetchClient({
        method: "POST",
        url: "https://snapsave.app/action.php?lang=en",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: "https://snapsave.app/"
        },
        data: { url }
      }, "SnapSave");
      const html = typeof res === "string" ? res : res?.data || JSON.stringify(res);
      const formats = [];
      const hdMatch = html.match(/href="([^"]*(?:fbcdn\.net|\.mp4)[^"]*)"[^>]*>[\s\S]*?(?:HD|720p|1080p)/i);
      if (hdMatch) {
        formats.push({
          id: "fb_hd",
          label: "Facebook Video (HD)",
          quality: "HD 720p/1080p",
          type: "video",
          ext: "mp4",
          url: hdMatch[1]
        });
      }
      const sdMatch = html.match(/href="([^"]*(?:fbcdn\.net|\.mp4)[^"]*)"/i);
      if (sdMatch && (!hdMatch || sdMatch[1] !== hdMatch[1])) {
        formats.push({
          id: "fb_sd",
          label: "Facebook Video (SD)",
          quality: "Standard SD",
          type: "video",
          ext: "mp4",
          url: sdMatch[1]
        });
      }
      if (formats.length > 0) {
        return {
          platform: "facebook",
          title: "Facebook Video",
          author: "Facebook Page / User",
          thumbnail: "",
          duration: 0,
          formats,
          photos: [],
          hasPdfOption: false
        };
      }
    } catch (err) {
      console.warn("[Skyc Scraper] SnapSave Facebook error:", err);
    }
    throw new Error("Facebook video could not be extracted.");
  }

  // src-scrapers/platforms/threads.js
  async function scrapeThreads(url, fetchClient) {
    try {
      const res = await fetchClient({
        method: "POST",
        url: "https://threadsphotodownloader.com/api/threads",
        headers: {
          "Content-Type": "application/json"
        },
        data: { url }
      }, "ThreadsDownloader");
      if (res?.media) {
        const formats = [];
        const photos = [];
        res.media.forEach((item, idx) => {
          if (item.type === "video") {
            formats.push({
              id: `threads_video_${idx + 1}`,
              label: `Threads Video ${idx + 1}`,
              quality: "HD",
              type: "video",
              ext: "mp4",
              url: item.url
            });
          } else {
            photos.push({
              id: `threads_photo_${idx + 1}`,
              label: `Photo ${idx + 1}`,
              url: item.url,
              ext: "jpg",
              type: "photo"
            });
          }
        });
        return {
          platform: "threads",
          title: res.caption || "Threads Post",
          author: res.user?.username || "Threads User",
          authorAvatar: res.user?.profile_pic || "",
          thumbnail: photos[0]?.url || "",
          duration: 0,
          formats,
          photos,
          hasPdfOption: photos.length > 1
        };
      }
    } catch (err) {
      console.warn("[Skyc Scraper] Threads error:", err);
    }
    throw new Error("Threads media could not be extracted.");
  }

  // src-scrapers/platforms/bandcamp.js
  async function scrapeBandcamp(url, fetchClient) {
    try {
      const html = await fetchClient({
        method: "GET",
        url,
        headers: {
          Accept: "text/html"
        }
      }, "Bandcamp");
      const htmlStr = typeof html === "string" ? html : JSON.stringify(html);
      const tralbumMatch = htmlStr.match(/data-tralbum="([^"]+)"/i);
      if (tralbumMatch) {
        const tralbum = JSON.parse(tralbumMatch[1].replace(/&quot;/g, '"'));
        const track = tralbum.trackinfo?.[0];
        const audioUrl = track?.file?.["mp3-128"];
        return {
          platform: "bandcamp",
          title: track?.title || "Bandcamp Track",
          author: tralbum.artist || "Bandcamp Artist",
          thumbnail: tralbum.art_id ? `https://f4.bcbits.com/img/a${tralbum.art_id}_10.jpg` : "",
          duration: track?.duration || 0,
          formats: audioUrl ? [
            {
              id: "bandcamp_mp3",
              label: "Original Audio (MP3 128kbps)",
              quality: "128kbps",
              type: "audio",
              ext: "mp3",
              url: audioUrl
            }
          ] : [],
          photos: [],
          hasPdfOption: false
        };
      }
    } catch (err) {
      console.warn("[Skyc Scraper] Bandcamp error:", err);
    }
    throw new Error("Bandcamp media could not be extracted.");
  }

  // src-scrapers/platforms/pixiv.js
  async function scrapePixiv(url, fetchClient) {
    const illustIdMatch = url.match(/artworks\/(\d+)/i) || url.match(/illust_id=(\d+)/i);
    const illustId = illustIdMatch ? illustIdMatch[1] : null;
    if (illustId) {
      try {
        const res = await fetchClient({
          method: "GET",
          url: `https://www.pixiv.net/ajax/illust/${illustId}`,
          headers: {
            Referer: "https://www.pixiv.net/",
            Accept: "application/json"
          }
        }, "Pixiv");
        if (res?.body) {
          const b = res.body;
          const photos = [];
          if (b.pageCount > 1) {
            const pagesRes = await fetchClient({
              method: "GET",
              url: `https://www.pixiv.net/ajax/illust/${illustId}/pages`,
              headers: { Referer: "https://www.pixiv.net/" }
            }, "PixivPages");
            if (Array.isArray(pagesRes?.body)) {
              pagesRes.body.forEach((p, idx) => {
                photos.push({
                  id: `pixiv_p${idx + 1}`,
                  label: `Page ${idx + 1} (Original)`,
                  url: p.urls?.original || p.urls?.regular,
                  ext: "jpg",
                  type: "photo"
                });
              });
            }
          } else {
            photos.push({
              id: "pixiv_original",
              label: "Original Full Resolution",
              url: b.urls?.original || b.urls?.regular,
              ext: "jpg",
              type: "photo"
            });
          }
          return {
            platform: "pixiv",
            title: b.title || "Pixiv Artwork",
            author: b.userName || "Pixiv Artist",
            authorAvatar: "",
            thumbnail: b.urls?.small || photos[0]?.url || "",
            duration: 0,
            formats: [],
            photos,
            hasPdfOption: photos.length > 1
          };
        }
      } catch (err) {
        console.warn("[Skyc Scraper] Pixiv error:", err);
      }
    }
    throw new Error("Pixiv artwork could not be extracted.");
  }

  // src-scrapers/platforms/bilibili.js
  async function scrapeBilibili(url, fetchClient) {
    const bvidMatch = url.match(/(BV[a-zA-Z0-9]+)/i);
    const bvid = bvidMatch ? bvidMatch[1] : null;
    if (bvid) {
      try {
        const res = await fetchClient({
          method: "GET",
          url: `https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`,
          headers: { Referer: "https://www.bilibili.com/" }
        }, "Bilibili");
        if (res?.data) {
          const d = res.data;
          const cid = d.cid;
          return {
            platform: "bilibili",
            title: d.title || "Bilibili Video",
            author: d.owner?.name || "Bilibili Creator",
            thumbnail: d.pic || "",
            duration: d.duration || 0,
            formats: [
              {
                id: "bili_1080p",
                label: "Bilibili Video (High Definition)",
                quality: "HD",
                type: "video",
                ext: "mp4",
                url: `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=64&type=&otype=json`
              }
            ],
            photos: [],
            hasPdfOption: false
          };
        }
      } catch (err) {
        console.warn("[Skyc Scraper] Bilibili error:", err);
      }
    }
    throw new Error("Bilibili video could not be extracted.");
  }

  // src-scrapers/platforms/douyin.js
  async function scrapeDouyin(url, fetchClient) {
    try {
      const res = await scrapeTikTok(url, fetchClient);
      res.platform = "douyin";
      return res;
    } catch (err) {
      console.warn("[Skyc Scraper] Douyin fallback attempt:", err);
      throw new Error("Douyin video could not be extracted.");
    }
  }

  // src-scrapers/platforms/rednote.js
  async function scrapeRedNote(url, fetchClient) {
    try {
      const res = await fetchClient({
        method: "POST",
        url: "https://dlpanda.com/id/rednote",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Referer: "https://dlpanda.com/"
        },
        data: { url }
      }, "DLPandaRedNote");
      const html = typeof res === "string" ? res : res?.data || JSON.stringify(res);
      const formats = [];
      const photos = [];
      const videoMatch = html.match(/href="([^"]*(?:sns-video|\.mp4)[^"]*)"/i);
      if (videoMatch) {
        formats.push({
          id: "rednote_video",
          label: "RedNote Video (No Watermark)",
          quality: "HD",
          type: "video",
          ext: "mp4",
          url: videoMatch[1]
        });
      }
      const imgMatches = [...html.matchAll(/<img[^>]+src="([^">]+(?:sns-webpic|ci\.xiaohongshu\.com)[^">]*)"/gi)];
      for (const im of imgMatches) {
        photos.push({
          id: `rednote_p${photos.length + 1}`,
          label: `Photo ${photos.length + 1}`,
          url: im[1],
          ext: "jpg",
          type: "photo"
        });
      }
      if (formats.length > 0 || photos.length > 0) {
        return {
          platform: "rednote",
          title: "RedNote Note",
          author: "RedNote Creator",
          thumbnail: photos[0]?.url || "",
          duration: 0,
          formats,
          photos,
          hasPdfOption: photos.length > 1
        };
      }
    } catch (err) {
      console.warn("[Skyc Scraper] RedNote error:", err);
    }
    throw new Error("RedNote post could not be extracted.");
  }

  // src-scrapers/platforms/reddit.js
  async function scrapeReddit(url, fetchClient) {
    try {
      const cleanUrl = url.split("?")[0].replace(/\/+$/, "") + ".json";
      const res = await fetchClient({
        method: "GET",
        url: cleanUrl,
        headers: {
          Accept: "application/json"
        }
      }, "RedditAPI");
      if (Array.isArray(res) && res[0]?.data?.children?.[0]?.data) {
        const post = res[0].data.children[0].data;
        const formats = [];
        const photos = [];
        if (post.secure_media?.reddit_video?.fallback_url || post.media?.reddit_video?.fallback_url) {
          const vUrl = (post.secure_media || post.media).reddit_video.fallback_url;
          formats.push({
            id: "reddit_video",
            label: "Reddit Video (Audio & Video)",
            quality: `${(post.secure_media || post.media).reddit_video.height || "720"}p`,
            type: "video",
            ext: "mp4",
            url: vUrl
          });
        }
        if (post.gallery_data && post.media_metadata) {
          post.gallery_data.items.forEach((item, idx) => {
            const meta = post.media_metadata[item.media_id];
            if (meta?.s?.u) {
              photos.push({
                id: `reddit_p${idx + 1}`,
                label: `Photo ${idx + 1}`,
                url: meta.s.u.replace(/&amp;/g, "&"),
                ext: "jpg",
                type: "photo"
              });
            }
          });
        } else if (post.url && post.url.match(/\.(jpg|jpeg|png|webp)$/i)) {
          photos.push({
            id: "reddit_image",
            label: "Full Resolution Image",
            url: post.url,
            ext: "jpg",
            type: "photo"
          });
        }
        return {
          platform: "reddit",
          title: post.title || "Reddit Post",
          author: `u/${post.author || "reddit_user"} in r/${post.subreddit || "all"}`,
          thumbnail: post.thumbnail?.startsWith("http") ? post.thumbnail : photos[0]?.url || "",
          duration: 0,
          formats,
          photos,
          hasPdfOption: photos.length > 1
        };
      }
    } catch (err) {
      console.warn("[Skyc Scraper] Reddit error:", err);
    }
    throw new Error("Reddit media could not be extracted.");
  }

  // src-scrapers/platforms/terabox.js
  async function scrapeTeraBox(url, fetchClient) {
    try {
      const res = await fetchClient({
        method: "POST",
        url: "https://terabox-downloader.com/api/get-info",
        headers: {
          "Content-Type": "application/json"
        },
        data: { url }
      }, "TeraBoxAPI");
      if (res?.download_url || res?.direct_link) {
        const dl = res.download_url || res.direct_link;
        return {
          platform: "terabox",
          title: res.filename || "TeraBox File",
          author: "TeraBox Shared Storage",
          thumbnail: res.thumb || "",
          duration: 0,
          formats: [
            {
              id: "terabox_direct",
              label: `Direct Download (${res.size || "Original"})`,
              quality: res.size || "Original",
              type: "video",
              ext: res.filename?.split(".").pop() || "mp4",
              url: dl
            }
          ],
          photos: [],
          hasPdfOption: false
        };
      }
    } catch (err) {
      console.warn("[Skyc Scraper] TeraBox error:", err);
    }
    throw new Error("TeraBox link could not be resolved.");
  }

  // src-scrapers/index.js
  var SCRAPER_VERSION = 3;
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
    return await handler(url, fetchClient);
  }
  return __toCommonJS(index_exports);
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = __SkycScraperEngine; }
if (typeof window !== 'undefined') { window.__SkycScraperEngine = __SkycScraperEngine; }
if (typeof globalThis !== 'undefined') { globalThis.__SkycScraperEngine = __SkycScraperEngine; }

