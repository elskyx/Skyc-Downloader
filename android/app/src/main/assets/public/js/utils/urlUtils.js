// public/js/utils/urlUtils.js

/**
 * Strips tracking parameters and normalizes URLs
 */
export function cleanUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  let trimmed = rawUrl.trim();

  // If text contains a URL surrounded by other text, extract it
  const urlMatch = trimmed.match(/https?:\/\/[^\s]+/i);
  if (urlMatch) {
    trimmed = urlMatch[0];
  }

  try {
    const urlObj = new URL(trimmed);
    const trackingParams = [
      "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
      "si", "fbclid", "igsh", "igshid", "feature", "source", "ref", "share_id",
      "_r", "is_from_webapp", "sender_device", "timestamp"
    ];
    for (const param of trackingParams) {
      urlObj.searchParams.delete(param);
    }
    return urlObj.toString();
  } catch (_) {
    return trimmed;
  }
}

/**
 * Detects the platform identifier from a URL
 */
export function detectPlatform(url) {
  if (!url) return "unknown";
  let hostname;
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`);
    if (!["http:", "https:"].includes(parsed.protocol)) return "generic";
    hostname = parsed.hostname.replace(/\.$/, "");
  } catch {
    return "generic";
  }
  const matches = domain => hostname === domain || hostname.endsWith(`.${domain}`);

  if (matches("tiktok.com")) return "tiktok";
  if (matches("douyin.com") || matches("iesdouyin.com")) return "douyin";
  if (matches("instagram.com")) return "instagram";
  if (matches("youtube.com") || matches("youtu.be")) return "youtube";
  if (matches("twitter.com") || matches("x.com")) return "twitter";
  if (matches("spotify.com")) return "spotify";
  if (matches("music.apple.com")) return "applemusic";
  // Pinterest runs one domain per country, such as pinterest.ca and pinterest.co.uk.
  if (/(^|\.)pinterest\.(com|[a-z]{2}|com?\.[a-z]{2})$/.test(hostname) || matches("pin.it")) return "pinterest";
  if (matches("facebook.com") || matches("fb.watch")) return "facebook";
  if (matches("threads.com") || matches("threads.net")) return "threads";
  if (matches("bandcamp.com")) return "bandcamp";
  if (matches("pixiv.net")) return "pixiv";
  if (matches("bilibili.com") || matches("b23.tv")) return "bilibili";
  if (["xiaohongshu.com", "rednote.com", "xhslink.com", "xhslink.cn"].some(matches)) return "rednote";
  if (matches("reddit.com") || matches("redd.it")) return "reddit";
  if (["terabox.com", "terabox.app", "teraboxapp.com", "1024tera.com", "1024terabox.com",
    "terasharelink.com", "freeterabox.com", "nephobox.com"].some(matches)) return "terabox";

  return "generic";
}

/**
 * Formats a platform key into display label
 */
export function getPlatformDisplayName(key) {
  const map = {
    tiktok: "TikTok",
    douyin: "Douyin",
    instagram: "Instagram",
    youtube: "YouTube",
    twitter: "X / Twitter",
    spotify: "Spotify",
    applemusic: "Apple Music",
    pinterest: "Pinterest",
    facebook: "Facebook",
    threads: "Threads",
    bandcamp: "Bandcamp",
    pixiv: "Pixiv",
    bilibili: "Bilibili",
    rednote: "RedNote",
    reddit: "Reddit",
    terabox: "TeraBox",
    generic: "Web"
  };
  return map[key] || "Unknown";
}
