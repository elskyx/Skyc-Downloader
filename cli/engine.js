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

function ensureSkycDir() {
  if (!fs.existsSync(SKYC_DIR)) {
    fs.mkdirSync(SKYC_DIR, { recursive: true });
  }
}

export const { detectPlatform } = globalThis.__SkycScraperEngine;
const { checkMediaFile, resolveMedia, withExtension, withRetry, MEDIA_PREFIX_BYTES } = globalThis.__SkycScraperEngine;

export function sanitizeFilename(title, maxLength = 80) {
  if (!title) return `skyc_${Date.now()}`;
  let clean = title.replace(/[\\/:*?"<>|]/g, "_").replace(/[\x00-\x1f]/g, "").trim();
  clean = clean.replace(/\s+/g, " ");
  // Half an emoji at the cut is not a valid file name.
  if (clean.length > maxLength) clean = clean.substring(0, maxLength).replace(/[\uD800-\uDBFF]$/, "").trim();
  clean = clean.replace(/[. ]+$/, "");
  if (!clean || /^\.+$/.test(clean)) return `skyc_${Date.now()}`;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(clean)) clean = `_${clean}`;
  return clean;
}

/** Node only says "fetch failed" and keeps the reason in `cause`. */
async function request(url, options) {
  try {
    return await fetch(url, options);
  } catch (err) {
    const reason = err?.cause?.code || err?.cause?.message;
    throw reason ? new Error(`${err.message} (${reason})`, { cause: err.cause }) : err;
  }
}

export async function cliFetch(options, serverName = "Server") {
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

  const res = await request(options.url, {
    method,
    headers,
    body: method !== "GET" ? body : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`${serverName} answered HTTP ${res.status}.`);

  const text = await res.text();
  if (options.rawText || options.responseType === "text" || options.expectHtml) {
    return options.withUrl ? { body: text, url: res.url } : text;
  }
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
  return resolveMedia(url, cliFetch, { onProgress: percent => onProgress(percent, 0, 100) });
}

/** Takes `filePath`, or "name (2).ext" and so on, by creating it empty. Creating is atomic; a check is not. */
async function reservePath(filePath) {
  // The extension rule of withExtension, so "Vol. 2 final" is not cut at the dot.
  const [, stem, ext = ""] = path.basename(filePath).match(/^(.*?)(\.[A-Za-z0-9]{1,5})?$/s);
  let candidate = filePath;
  for (let number = 2; number < 1000; number++) {
    try {
      await (await fs.promises.open(candidate, "wx")).close();
      return candidate;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    }
    candidate = path.join(path.dirname(filePath), `${stem} (${number})${ext}`);
  }
  throw new Error(`Too many files are already named ${path.basename(filePath)}`);
}

// Write elsewhere first, so a failure leaves nothing behind. An existing file is never replaced.
async function saveStaged(destPath, write) {
  const dir = path.dirname(destPath);
  await fs.promises.mkdir(dir, { recursive: true });
  const staging = await fs.promises.mkdtemp(path.join(dir, ".skyc-"));
  const partial = path.join(staging, "partial");
  try {
    const { size, path: wantedPath = destPath } = await write(partial);
    const finalPath = await reservePath(wantedPath);
    try {
      await fs.promises.rename(partial, finalPath);
    } catch (err) {
      await fs.promises.rm(finalPath, { force: true });
      throw err;
    }
    return { path: finalPath, size };
  } finally {
    await fs.promises.rm(staging, { recursive: true, force: true });
  }
}

/**
 * Saves a file after checking that it is the requested media. `kind` is the
 * option's type; the returned path carries the extension the file really has.
 */
export async function downloadMediaFile(downloadUrl, destPath, onProgress = () => {}, { headers = {}, kind = "" } = {}) {
  const targetUrl = await resolveStreamUrl(downloadUrl, onProgress);
  // Every attempt starts again and leaves no partial file behind.
  return withRetry(() => transferMedia(targetUrl, destPath, onProgress, headers, kind), { within: Infinity, label: "Download" });
}

async function transferMedia(targetUrl, destPath, onProgress, headers, kind) {
  const res = await request(targetUrl, { headers: { "User-Agent": CHROME_UA, ...headers } });
  if (!res.ok || !res.body || res.status === 206 || res.headers.has("content-range")) {
    await res.body?.cancel().catch(() => {});
    if (!res.ok) throw new Error(`HTTP Error ${res.status}. Check the media link and retry.`);
    throw new Error(`The server sent an empty or incomplete file (HTTP ${res.status}). Refresh the link and retry.`);
  }

  const mime = res.headers.get("content-type") || "";
  const declared = path.extname(destPath).slice(1);
  const totalBytes = parseInt(res.headers.get("content-length") || "0", 10);
  return saveStaged(destPath, async partial => {
    let downloadedBytes = 0;
    let ext = "";
    // Inspect a bounded prefix even when the first chunk contains only a few bytes.
    const prefix = Buffer.alloc(MEDIA_PREFIX_BYTES);
    const check = length => {
      ext = checkMediaFile(prefix.subarray(0, length), { kind, ext: declared, mime });
    };
    await pipeline(res.body, async function* (chunks) {
      for await (const chunk of chunks) {
        if (downloadedBytes < prefix.length) {
          prefix.set(chunk.subarray(0, prefix.length - downloadedBytes), downloadedBytes);
          if (downloadedBytes + chunk.length >= prefix.length) check(prefix.length);
        }
        downloadedBytes += chunk.length;
        if (totalBytes > 0) onProgress(Math.min(99, Math.round(downloadedBytes / totalBytes * 100)), downloadedBytes, totalBytes);
        yield chunk;
      }
    }, fs.createWriteStream(partial));
    if (!downloadedBytes ||
        (totalBytes && !res.headers.has("content-encoding") && downloadedBytes !== totalBytes)) {
      throw new Error("Empty or incomplete download");
    }
    if (downloadedBytes < prefix.length) check(downloadedBytes);
    return { size: downloadedBytes, path: withExtension(destPath, ext) };
  });
}

/** `images` holds links, or photo options when their host needs extra headers. */
export async function compileImagesToPdf(images, destPath, onProgress = () => {}) {
  const { PDFDocument } = await import("pdf-lib");
  const pdfDoc = await PDFDocument.create();
  const total = images.length;
  if (!total) throw new Error("No images provided");

  for (let i = 0; i < total; i++) {
    onProgress(Math.round(((i + 1) / total) * 100), i + 1, total);
    try {
      const { url, headers } = typeof images[i] === "string" ? { url: images[i] } : images[i];
      const res = await request(url, { headers: { "User-Agent": CHROME_UA, ...headers } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const imgBytes = new Uint8Array(await res.arrayBuffer());
      const mime = res.headers.get("content-type") || "";
      const imgType = checkMediaFile(imgBytes, { kind: "photo", ext: "", mime });
      let img;
      if (imgType === "png") {
        img = await pdfDoc.embedPng(imgBytes);
      } else if (imgType === "jpg" || imgType === "jpeg") {
        img = await pdfDoc.embedJpg(imgBytes);
      } else {
        throw new Error(`Unsupported image format (${imgType || "unknown"}). Only PNG and JPEG are supported in PDFs.`);
      }

      const { width, height } = img.scale(1.0);
      const page = pdfDoc.addPage([width, height]);
      page.drawImage(img, { x: 0, y: 0, width, height });
    } catch (error) {
      throw new Error(`Image ${i + 1} of ${total} failed: ${error.message}`);
    }
  }

  const pdfBytes = await pdfDoc.save();
  return saveStaged(destPath, async partial => {
    await fs.promises.writeFile(partial, pdfBytes);
    return { size: pdfBytes.length };
  });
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
    ensureSkycDir();
    fs.writeFileSync(HISTORY_PATH, JSON.stringify(list, null, 2));
  } catch (_) {}
}

export function clearHistory() {
  try {
    ensureSkycDir();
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
    ensureSkycDir();
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
  } catch (_) {}
}
