// public/js/downloader/storage.js
import { checkMediaFile, withExtension, MEDIA_PREFIX_BYTES } from "../utils/mediaFile.js";
import { withRetry } from "../utils/retry.js";
import { callNativeHttp, hasNativeHttpMethod } from "../utils/nativeBridge.js";

const asError = err => (err instanceof Error ? err : new Error(String(err)));
const baseName = path => String(path).split(/[\\/]/).pop();

/** "name.ext", or "name (2).ext" and so on when the folder already holds it. */
async function freeName(Filesystem, folder, filename) {
  const [, stem, ext] = filename.match(/^(.*?)(\.[A-Za-z0-9]{1,5})?$/);
  for (let number = 1; number < 1000; number++) {
    const name = number === 1 ? filename : `${stem} (${number})${ext || ""}`;
    const taken = await Filesystem.stat({ path: `${folder}/${name}`, directory: "DOCUMENTS" })
      .then(() => true, () => false);
    if (!taken) return name;
  }
  throw new Error(`Too many files are already named ${filename}`);
}

/** Reads a complete media file and tells which extension it should have. */
async function readMedia(response, { kind, ext }) {
  if (!response.ok || response.status === 206) {
    throw new Error("Media request failed (HTTP " + response.status + ").");
  }
  const blob = await response.blob();
  const expected = response.headers.get("content-length");
  if (!blob.size || (expected && !response.headers.has("content-encoding") && Number(expected) !== blob.size)) {
    throw new Error("Empty or incomplete download.");
  }
  const prefix = new Uint8Array(await blob.slice(0, MEDIA_PREFIX_BYTES).arrayBuffer());
  const mime = response.headers.get("content-type") || "";
  return { blob, ext: checkMediaFile(prefix, { kind, ext, mime }) };
}

/**
 * High-performance streaming media downloader and storage coordinator.
 * Uses native OS streaming transports when available to avoid CORS restrictions
 * and eliminate large JavaScript memory buffers:
 * 1. Windows Tauri Desktop: Reqwest native chunk streaming directly to user folder
 * 2. Android: OkHttp native bridge streaming directly to public media storage + MediaScanner
 * 3. Web: validate the response before handing the file to the browser
 *
 * Every transport checks the first bytes against `kind` ("video", "audio",
 * "photo" or "file"). The returned `filename` has the extension the file really is.
 * After a lost connection the download starts again; no partial file stays behind.
 */
export async function downloadAndSaveMediaStream(request) {
  if (!request.url) throw new Error("No download URL provided");
  return withRetry(() => transferMedia(request), { within: Infinity, label: "Download" });
}

async function transferMedia({
  url,
  filename,
  subfolder = "Movies/Skyc",
  kind = "",
  headers = {},
  onProgress = () => {},
}) {
  // 1. Windows Tauri Desktop Native Streaming (Reqwest -> Tokio File)
  if (window.__TAURI__?.core?.invoke) {
    let unlisten = null;
    try {
      onProgress(10, "Connecting native desktop stream...");

      // Listen for chunk-by-chunk real-time progress events from Rust
      if (window.__TAURI__?.event?.listen) {
        unlisten = await window.__TAURI__.event.listen("skyc://download-progress", (event) => {
          const payload = event.payload;
          if (payload && payload.filename === filename) {
            if (payload.total && payload.total > 0) {
              const mbDownloaded = (payload.downloaded / 1048576).toFixed(1);
              const mbTotal = (payload.total / 1048576).toFixed(1);
              onProgress(payload.percent, `Downloading ${mbDownloaded} / ${mbTotal} MB`);
            } else {
              const mbDownloaded = (payload.downloaded / 1048576).toFixed(1);
              onProgress(payload.percent || 0, `Streaming ${mbDownloaded} MB...`);
            }
          }
        });
      }

      const res = await window.__TAURI__.core.invoke("download_media_stream", {
        url,
        filename,
        subfolder,
        kind,
        headers,
      });

      onProgress(100, "Saved to device");
      return { success: true, path: res.path, filename: res.filename, fileSize: res.file_size };
    } catch (err) {
      throw asError(err);
    } finally {
      if (unlisten) unlisten();
    }
  }

  // 2. Android Native Bridge Streaming (OkHttp -> Public Media File)
  if (hasNativeHttpMethod("downloadFileNativeAsync", "downloadFileNative")) {
    onProgress(15, "Connecting Android native stream...");
    const payload = JSON.stringify({ url, filename, subfolder, kind, headers });
    const rawRes = await callNativeHttp("downloadFileNativeAsync", "downloadFileNative", payload, 600_000);
    const res = JSON.parse(rawRes);
    if (!res?.success) throw new Error(res?.error || "Android download failed");
    onProgress(100, "Saved to device");
    return res;
  }

  // An HTTP failure must never become a successful entry in the gallery.
  // Browsers forbid a custom Referer, so `headers` only works in the apps.
  onProgress(20, "Fetching media stream...");
  const { blob, ext } = await readMedia(await fetch(url), { kind, ext: filename.split(".").pop() });
  onProgress(85, "Preparing media file...");
  const finalName = withExtension(filename, ext);
  return { filename: finalName, ...await saveMediaFile({ data: blob, filename: finalName, subfolder }) };
}

/**
 * Loads one picture into memory. The apps ask their native side, because many
 * image hosts send no CORS header or expect a Referer.
 */
export async function fetchImageBytes({ url, headers = {} }) {
  if (window.__TAURI__?.core?.invoke) {
    try {
      return new Uint8Array(await window.__TAURI__.core.invoke("fetch_image_bytes", { url, headers }));
    } catch (err) {
      throw asError(err);
    }
  }
  if (hasNativeHttpMethod("fetchImageBytesAsync", "fetchImageBytes")) {
    const rawRes = await callNativeHttp("fetchImageBytesAsync", "fetchImageBytes", JSON.stringify({ url, headers }), 180_000);
    const res = JSON.parse(rawRes);
    if (!res?.success) throw new Error(res?.error || "Image download failed");
    return Uint8Array.from(atob(res.data), char => char.charCodeAt(0));
  }
  const { blob } = await readMedia(await fetch(url), { kind: "photo", ext: "" });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Saves a Blob or ArrayBuffer to the user's device filesystem
 */
export async function saveMediaFile({
  data,
  filename,
  subfolder = "Movies/Skyc",
  mimeType = "video/mp4",
  onProgress = () => {},
}) {
  // 1. Android Capacitor Environment
  if (window.Capacitor?.Plugins?.Filesystem) {
    try {
      const { Filesystem } = window.Capacitor.Plugins;

      // Convert Blob to Base64
      const reader = new FileReader();
      const base64Data = await new Promise((resolve, reject) => {
        reader.onloadend = () => {
          const res = reader.result;
          const base64 = typeof res === "string" ? res.split(",")[1] : "";
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(data instanceof Blob ? data : new Blob([data], { type: mimeType }));
      });

      const name = await freeName(Filesystem, subfolder, filename);
      const fullPath = `${subfolder}/${name}`;
      await Filesystem.writeFile({
        path: fullPath,
        data: base64Data,
        directory: "DOCUMENTS",
        recursive: true,
      });

      const dataSize = data.size || (data.byteLength ? data.byteLength : 0);
      return { success: true, path: fullPath, filename: name, fileSize: dataSize };
    } catch (androidErr) {
      throw new Error("Android could not save the file.", { cause: androidErr });
    }
  }

  // 2. Windows Tauri Desktop Environment
  if (window.__TAURI__?.core?.invoke) {
    try {
      const buffer = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
      const bytes = Array.from(new Uint8Array(buffer));
      const res = await window.__TAURI__.core.invoke("save_media_file", {
        filename,
        subfolder,
        bytes,
      });
      return { success: true, path: res, filename: baseName(res), fileSize: bytes.length };
    } catch (tauriErr) {
      throw asError(tauriErr);
    }
  }

  // 3. Web Browser Fallback (Anchor Download via Object URL)
  const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);

  return { isExternalDispatch: true, filename, fileSize: blob.size };
}
