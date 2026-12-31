// public/js/downloader/filename.js

/**
 * Sanitizes a title string into a safe file name across Android, Windows, and Linux
 */
export function sanitizeFilename(title, maxLength = 80) {
  if (!title || typeof title !== "string") {
    return `skyc_${Date.now()}`;
  }

  // Remove invalid file name characters across Windows/Android/Linux: \ / : * ? " < > |
  let clean = title
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/[\x00-\x1f\x80-\x9f]/g, "")
    .trim();

  // Strip excessive spaces or underscores
  clean = clean.replace(/\s+/g, " ").replace(/_+/g, "_");

  if (clean.length > maxLength) {
    // Half an emoji at the cut is not valid text, and native code refuses the name.
    clean = clean.substring(0, maxLength).replace(/[\uD800-\uDBFF]$/, "").trim();
  }

  // Windows forbids trailing dots/spaces, dot-only names, and DOS device names.
  clean = clean.replace(/[. ]+$/, "");
  if (!clean || /^\.+$/.test(clean)) {
    return `skyc_${Date.now()}`;
  }
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(clean)) {
    clean = `_${clean}`;
  }

  return clean;
}

/**
 * Determines target folder based on media type (Movies, Music, Pictures or Download)
 */
export function getMediaTargetDirectory(mediaType) {
  let custom = null;
  if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
    try {
      custom = localStorage.getItem("skyc_custom_storage_dir");
    } catch (_) {}
  }
  if (custom && custom.trim()) return custom.trim();

  const type = (mediaType || "").toLowerCase();
  if (type === "audio" || type === "music" || type === "mp3" || type === "flac") {
    return "Music/Skyc";
  }
  if (type === "photo" || type === "image" || type === "pdf") {
    return "Pictures/Skyc";
  }
  // Android accepts archives and documents only in the shared Download folder.
  if (type === "file") return "Download/Skyc";
  return "Movies/Skyc";
}

/** Everything the download needs to know about the option picked from a post. */
export function downloadTarget(data, option) {
  const kind = option.type || "video";
  const title = option.title || data.title;
  const ext = option.ext || (kind === "audio" ? "mp3" : "mp4");
  return {
    title,
    kind,
    headers: option.headers || {},
    filename: `${sanitizeFilename(title)}.${ext}`,
    subfolder: getMediaTargetDirectory(kind),
  };
}
