import { pipeline } from "node:stream/promises";
import "./bundle.js";
import fs from "fs";
import path from "path";
import os from "os";

export const CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
export const DEFAULT_DOWNLOAD_DIR = path.join(os.homedir(), "Downloads", "Skyc");
export const SKYC_DIR = path.join(os.homedir(), ".skyc");
export const CONFIG_PATH = path.join(SKYC_DIR, "config.json");
export const HISTORY_PATH = path.join(SKYC_DIR, "history.json");

// Ensure .skyc config directory exists
if (!fs.existsSync(SKYC_DIR)) {
  fs.mkdirSync(SKYC_DIR, { recursive: true });
}

export const { detectPlatform } = globalThis.__SkycScraperEngine;

export function sanitizeFilename(title, maxLength = 80) {
  if (!title) return `skyc_${Date.now()}`;
  let clean = title.replace(/[\\/:*?"<>|]/g, "_").replace(/[\x00-\x1f]/g, "").trim();
  clean = clean.replace(/\s+/g, " ");
  if (clean.length > maxLength) clean = clean.substring(0, maxLength).trim();
  return clean || `skyc_${Date.now()}`;
}

export async function cliFetch(options) {
  const method = (options.method || (options.data ? "POST" : "GET")).toUpperCase();
  const headers = { "User-Agent": CHROME_UA, ...options.headers };

  let body = options.data || null;
  if (typeof body === "object" && body !== null) {
    if (headers["Content-Type"]?.includes("application/json")) {
      body = JSON.stringify(body);
    } else if (headers["Content-Type"]?.includes("application/x-www-form-urlencoded")) {
      body = new URLSearchParams(body).toString();
    }
  }

  const res = await fetch(options.url, {
    method,
    headers,
    body: method !== "GET" ? body : undefined,
  });

  if (options.rawText || options.responseType === "text" || options.expectHtml) return res.text();
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return await res.json();
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (_) {
    return text;
  }
}

export async function scrapeUrl(url) {
  return globalThis.__SkycScraperEngine.extractMedia(url, cliFetch);
}

export async function resolveStreamUrl(url, onProgress = () => {}) {
  if (url.startsWith("youtube_resolve:")) {
    const parts = url.split(":");
    const format = parts[1] || "mp4";
    const videoId = parts[2];

    onProgress(15, 0, 100);

    // ymcdn converter
    try {
      const ymHeaders = {
        Origin: "https://ytmp3.mobi",
        Referer: "https://ytmp3.mobi/en8/",
        "User-Agent": CHROME_UA,
        Accept: "*/*",
      };
      const initRes = await fetch(`https://a.ymcdn.org/api/v1/init?p=y&23=1llum1n471&_=${Math.random()}`, { headers: ymHeaders });
      const initData = await initRes.json();

      if (initData?.convertURL) {
        let convRes = await fetch(`${initData.convertURL}&v=${videoId}&f=${format}&_=${Math.random()}`, { headers: ymHeaders });
        let convData = await convRes.json();

        while (convData?.redirect > 0 && convData.redirectURL) {
          convRes = await fetch(`${convData.redirectURL}&v=${videoId}&f=${format}&_=${Math.random()}`, { headers: ymHeaders });
          convData = await convRes.json();
        }

        if (convData && !convData.error) {
          let progress = 0;
          let finalUrl = convData.downloadURL;
          let attempts = 0;
          while (progress < 3 && attempts < 12) {
            await new Promise((r) => setTimeout(r, 1200));
            attempts++;
            if (convData.progressURL) {
              const pRes = await fetch(`${convData.progressURL}&_=${Math.random()}`, { headers: ymHeaders });
              const pData = await pRes.json();
              progress = pData?.progress ?? 0;
              if (pData?.downloadURL) finalUrl = pData.downloadURL;
              if (progress >= 3) break;
            }
          }
          if (finalUrl) {
            return finalUrl.startsWith("//") ? `https:${finalUrl}` : finalUrl;
          }
        }
      }
    } catch (_) {}

    // Piped API progressive stream fallback
    try {
      const pRes = await fetch(`https://api.piped.private.coffee/streams/${videoId}`, { headers: { "User-Agent": CHROME_UA } });
      if (pRes.ok) {
        const pData = await pRes.json();
        if (format === "mp3") {
          const audio = pData.audioStreams?.[0];
          if (audio?.url) return audio.url;
        } else {
          const vid = pData.videoStreams?.find((s) => s.format === "MPEG_4" || s.quality?.includes("720") || s.quality?.includes("360")) || pData.videoStreams?.[0];
          if (vid?.url) return vid.url;
        }
      }
    } catch (_) {}

    throw new Error("Unable to resolve YouTube stream. Please try again.");
  }

  // Spotify Lossless FLAC Token (Mornye Engine)
  if (url.startsWith("spotiflac_resolve:")) {
    const trackId = url.replace("spotiflac_resolve:", "").trim();
    onProgress(25, 0, 100);

    // Tier A: Mornye Provider Gateway
    try {
      const qbzRes = await fetch("https://api.zarz.moe/v2/qbz", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": CHROME_UA },
        body: JSON.stringify({ id: trackId, type: "track", url: `https://open.spotify.com/track/${trackId}`, quality: "27" }),
      });
      if (qbzRes.ok) {
        const qbzData = await qbzRes.json();
        const dlUrl = qbzData?.url || qbzData?.download_url || qbzData?.link;
        if (dlUrl) return dlUrl;
      }
    } catch (_) {}

    // Tier B: High-definition SpotiDown Stream
    try {
      const spotRes = await fetch("https://spotidown.com/api/download-track", {
        method: "POST",
        headers: { "Content-Type": "application/json", Referer: "https://spotidown.com/", "User-Agent": CHROME_UA },
        body: JSON.stringify({ url: `https://open.spotify.com/track/${trackId}`, id: trackId }),
      });
      if (spotRes.ok) {
        const spotData = await spotRes.json();
        if (spotData?.downloadUrl) return spotData.downloadUrl;
      }
    } catch (_) {}

    // Tier C: SpotifyDown Mirror
    try {
      const sdownRes = await fetch("https://api.spotifydown.com/download", {
        method: "POST",
        headers: { "Content-Type": "application/json", Referer: "https://spotifydown.com/", "User-Agent": CHROME_UA },
        body: JSON.stringify({ link: `https://open.spotify.com/track/${trackId}` }),
      });
      if (sdownRes.ok) {
        const sdownData = await sdownRes.json();
        if (sdownData?.success && sdownData?.link) return sdownData.link;
      }
    } catch (_) {}

    throw new Error(`Unable to resolve lossless FLAC stream for Spotify track ${trackId}`);
  }

  // Spotify MP3 Token
  if (url.startsWith("spotidown_resolve:")) {
    const trackId = url.replace("spotidown_resolve:", "").trim();
    onProgress(25, 0, 100);
    try {
      const spotRes = await fetch("https://spotidown.com/api/download-track", {
        method: "POST",
        headers: { "Content-Type": "application/json", Referer: "https://spotidown.com/", "User-Agent": CHROME_UA },
        body: JSON.stringify({ id: trackId }),
      });
      if (spotRes.ok) {
        const spotData = await spotRes.json();
        if (spotData?.downloadUrl) return spotData.downloadUrl;
      }
    } catch (_) {}
    throw new Error("Unable to resolve Spotify audio stream");
  }

  // Apple Music Token
  if (url.startsWith("applemusic_resolve:")) {
    const payloadStr = url.replace("applemusic_resolve:", "");
    onProgress(25, 0, 100);
    try {
      const res = await fetch("https://aplmate.com/action/track", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Requested-With": "XMLHttpRequest",
          Referer: "https://aplmate.com/",
          Origin: "https://aplmate.com",
          "User-Agent": CHROME_UA,
        },
        body: payloadStr,
      });
      if (res.ok) {
        const parsed = await res.json();
        const html = parsed?.data || "";
        const linkMatch = html.match(/href="([^"]*(?:\/dl\?token=|download)[^"]*)"/i);
        if (linkMatch) {
          let resolved = linkMatch[1];
          if (!resolved.startsWith("http")) resolved = `https://aplmate.com${resolved}`;
          return resolved;
        }
      }
    } catch (_) {}
    throw new Error("Unable to resolve Apple Music stream");
  }

  return url;
}

export async function downloadMediaFile(downloadUrl, destPath, onProgress = () => {}) {
  const dir = path.dirname(destPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const targetUrl = await resolveStreamUrl(downloadUrl, onProgress);
  const res = await fetch(targetUrl, { headers: { "User-Agent": CHROME_UA } });
  if (!res.ok) throw new Error(`HTTP Error ${res.status}`);

  const totalBytes = parseInt(res.headers.get("content-length") || "0", 10);
  let downloadedBytes = 0;
  const staging = await fs.promises.mkdtemp(path.join(dir, ".skyc-"));
  const partial = path.join(staging, "partial");
  try {
    await pipeline(res.body, async function* (chunks) {
      for await (const chunk of chunks) {
        downloadedBytes += chunk.length;
        if (totalBytes > 0) onProgress(Math.min(99, Math.round(downloadedBytes / totalBytes * 100)), downloadedBytes, totalBytes);
        yield chunk;
      }
    }, fs.createWriteStream(partial));
    if (!downloadedBytes || res.status === 206 ||
        (totalBytes && !res.headers.has("content-encoding") && downloadedBytes !== totalBytes)) {
      throw new Error("Empty or incomplete download");
    }
    await fs.promises.rename(partial, destPath);
  } finally {
    await fs.promises.rm(staging, { recursive: true, force: true });
  }
  return { path: destPath, size: downloadedBytes };
}

export async function compileImagesToPdf(imageUrls, destPath, onProgress = () => {}) {
  const { PDFDocument } = await import("pdf-lib");
  const pdfDoc = await PDFDocument.create();
  const total = imageUrls.length;
  if (!total) throw new Error("No images provided");

  for (let i = 0; i < total; i++) {
    onProgress(Math.round(((i + 1) / total) * 100), i + 1, total);
    try {
      const res = await fetch(imageUrls[i]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const imgBytes = new Uint8Array(await res.arrayBuffer());
      const img = imgBytes[0] === 0x89 && imgBytes[1] === 0x50
        ? await pdfDoc.embedPng(imgBytes)
        : await pdfDoc.embedJpg(imgBytes);

      const { width, height } = img.scale(1.0);
      const page = pdfDoc.addPage([width, height]);
      page.drawImage(img, { x: 0, y: 0, width, height });
    } catch (error) {
      throw new Error(`Image ${i + 1} of ${total} failed: ${error.message}`);
    }
  }

  const pdfBytes = await pdfDoc.save();
  const dir = path.dirname(destPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(destPath, Buffer.from(pdfBytes));
  return { path: destPath, size: pdfBytes.length };
}

export function getHistory() {
  try {
    if (fs.existsSync(HISTORY_PATH)) {
      const items = JSON.parse(fs.readFileSync(HISTORY_PATH, "utf-8"));
      return Array.isArray(items) ? items.filter(Boolean) : [];
    }
  } catch (_) {}
  return [];
}

export function addToHistory(item) {
  const list = getHistory();
  list.unshift(item);
  if (list.length > 500) list.pop();
  try {
    fs.writeFileSync(HISTORY_PATH, JSON.stringify(list, null, 2));
  } catch (_) {}
}

export function clearHistory() {
  try {
    fs.writeFileSync(HISTORY_PATH, "[]");
  } catch (_) {}
}

export function getStats() {
  const history = getHistory();
  let totalBytes = 0;
  history.forEach((h) => (totalBytes += h.size || 0));
  return { count: history.length, totalBytes };
}

export function getSavedConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
    }
  } catch (_) {}
  return { downloadDir: DEFAULT_DOWNLOAD_DIR };
}

export function saveConfig(cfg) {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
  } catch (_) {}
}
