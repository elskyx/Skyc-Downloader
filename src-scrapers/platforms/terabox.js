// src-scrapers/platforms/terabox.js
// TeraBox has no public file link, so the share is resolved by a third party.
import { CLIENT_UA } from "../lib/http.js";
import { firstSuccess } from "../lib/retry.js";

const TYPES = {
  video: ["mp4", "mkv", "mov", "webm", "avi", "m4v", "3gp", "ts", "flv"],
  audio: ["mp3", "m4a", "flac", "wav", "ogg", "opus", "aac"],
  photo: ["jpg", "jpeg", "png", "gif", "webp", "heic", "avif"],
};
const EXECUTABLE_EXTS = new Set(["exe", "msi", "bat", "cmd", "ps1", "vbs", "js", "jse", "scr", "apk", "sh", "jar", "dll", "com"]);

export async function scrapeTeraBox(url, fetchClient) {
  return firstSuccess([["sechno", async () => {
    const res = await fetchClient({
      method: "POST",
      url: "https://sechno.com/api/terabox",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": CLIENT_UA,
        Origin: "https://sechno.com",
        Referer: "https://sechno.com/tools/terabox-downloader",
      },
      data: { url },
    }, "TeraBox");

    const files = (res?.files || []).filter(file => !file.isDir && /^https?:\/\//i.test(file.downloadUrl));
    if (!files.length) throw new Error(res?.message || res?.error || "the share is empty, private or expired");

    const options = files.map((file, i) => {
      const name = String(file.filename || res.title || "TeraBox File");
      const ext = name.match(/\.([a-z0-9]{1,5})$/i)?.[1].toLowerCase() || "bin";
      const type = Object.keys(TYPES).find(kind => TYPES[kind].includes(ext)) || "file";
      const isExecutable = EXECUTABLE_EXTS.has(ext);
      const baseLabel = `${files.length > 1 ? name : "Original File"}${file.sizeFormatted ? ` (${file.sizeFormatted})` : ""}`;
      return {
        id: `terabox_${i + 1}`,
        label: isExecutable ? `${baseLabel} [Executable — verify before opening]` : baseLabel,
        quality: "Original",
        type,
        ext,
        url: file.downloadUrl,
        title: name.replace(/\.[a-z0-9]{1,5}$/i, ""),
        ...(isExecutable && { warning: "Executable file — verify source before opening." }),
      };
    });
    return {
      platform: "terabox",
      title: options.length > 1 && res.title ? res.title : options[0].title,
      author: "TeraBox Shared File",
      thumbnail: files[0].thumbUrl || "",
      duration: 0,
      formats: options,
      photos: [],
    };
  }]], "TeraBox");
}
