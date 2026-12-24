// src-scrapers/index.js
import { detectPlatform } from "../public/js/utils/urlUtils.js";
import { checkMediaFile, withExtension, MEDIA_PREFIX_BYTES } from "../public/js/utils/mediaFile.js";
import { withRetry } from "../public/js/utils/retry.js";
import { numberedTitle } from "./lib/http.js";
import { scrapeTikTok } from "./platforms/tiktok.js";
import { scrapeInstagram } from "./platforms/instagram.js";
import { resolveYouTube, scrapeYouTube } from "./platforms/youtube.js";
import { scrapeTwitter } from "./platforms/twitter.js";
import { scrapeSpotify } from "./platforms/spotify.js";
import { scrapeAppleMusic } from "./platforms/applemusic.js";
import { scrapePinterest } from "./platforms/pinterest.js";
import { scrapeFacebook } from "./platforms/facebook.js";
import { scrapeThreads } from "./platforms/threads.js";
import { scrapeBandcamp } from "./platforms/bandcamp.js";
import { scrapePixiv } from "./platforms/pixiv.js";
import { scrapeBilibili } from "./platforms/bilibili.js";
import { scrapeDouyin } from "./platforms/douyin.js";
import { scrapeRedNote } from "./platforms/rednote.js";
import { scrapeReddit } from "./platforms/reddit.js";
import { scrapeTeraBox } from "./platforms/terabox.js";

// The CLI ships without public/, so it takes the shared helpers from this bundle.
export { detectPlatform, checkMediaFile, withExtension, withRetry, MEDIA_PREFIX_BYTES };
export const SCRAPER_VERSION = 4;

export const PLATFORM_REGISTRY = {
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
  terabox: scrapeTeraBox,
};

/**
 * Universal Scraper Dispatcher
 *
 * Every option carries { url, type, ext, label }. Two fields are optional:
 * `headers` for files whose host checks them, and `title` when one post holds
 * several files, so saving the second one does not replace the first.
 */
export async function extractMedia(url, fetchClient) {
  if (!url || typeof url !== "string") {
    throw new Error("Invalid or empty URL provided.");
  }

  const platform = detectPlatform(url);
  const handler = PLATFORM_REGISTRY[platform];

  if (!handler) {
    throw new Error(`Platform '${platform}' is not supported yet.`);
  }

  const media = await handler(url, fetchClient);
  const usable = option => typeof option?.url === "string" && option.url.trim().length > 0;
  const formats = (media.formats || []).filter(usable);
  const photos = (media.photos || []).filter(usable);
  if (!formats.length && !photos.length) {
    throw new Error("No downloadable media found. Check that the post is public and contains media.");
  }
  return {
    ...media,
    formats,
    photos: photos.length > 1 ? photos.map((photo, i) => ({ title: numberedTitle(media.title, i + 1), ...photo })) : photos,
    hasPdfOption: photos.length > 1,
  };
}

/** True for options whose file link must be requested right before the download. */
export function needsResolving(url) {
  return typeof url === "string" && url.startsWith("youtube_resolve:");
}

/** Returns the direct link of an option. Part of the bundle, so it can be patched over the air. */
export async function resolveMedia(url, fetchClient, options) {
  return needsResolving(url) ? resolveYouTube(url, fetchClient, options) : url;
}
