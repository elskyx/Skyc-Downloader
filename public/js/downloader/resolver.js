// public/js/downloader/resolver.js
import { scraperFetch } from "../scrapers/httpHelper.js";
import { getScraperEngine } from "../scrapers/index.js";

/**
 * Checks if a media stream URL requires an async secondary resolution pass
 */
export function needsAsyncResolving(url) {
  return typeof url === "string" && url.startsWith("youtube_resolve:");
}

function cobaltInstance() {
  try {
    return localStorage.getItem("skyc_cobalt_instance") || "";
  } catch (_) {
    return "";
  }
}

/**
 * Resolves indirect tokens to direct downloadable media URLs. The sources live
 * in the scraper bundle, so a change on their side needs no new app version.
 */
export async function resolveDownloadUrl({ url, updateProgress = () => {}, isCancelled = () => false }) {
  if (!url) throw new Error("Empty URL passed to resolver");
  if (!needsAsyncResolving(url)) return url;

  const engine = await getScraperEngine();
  return engine.resolveMedia(url, scraperFetch, {
    onProgress: updateProgress,
    isCancelled,
    cobaltUrl: cobaltInstance(),
  });
}
