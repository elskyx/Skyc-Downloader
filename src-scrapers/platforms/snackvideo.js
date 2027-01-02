// src-scrapers/platforms/snackvideo.js
// SnackVideo serves its public pages to phones first (Kwai infrastructure).
// The page marks each clip up with schema.org VideoObject JSON-LD that carries
// the direct MP4 URL and cover art; Skyc reuses that instead of a converter.
import { finalError, PHONE_UA } from "../lib/http.js";
import { firstSuccess } from "../lib/retry.js";

function parseVideoObjects(html) {
  const videos = [];
  const re = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    let data;
    try {
      data = JSON.parse(match[1]);
    } catch {
      continue;
    }
    const list = Array.isArray(data) ? data : [data];
    for (const item of list) {
      if (item?.["@type"] === "VideoObject" && typeof item.contentUrl === "string") {
        videos.push(item);
      }
    }
  }
  return videos;
}

export async function scrapeSnackVideo(url, fetchClient) {
  const html = await fetchClient({
    method: "GET",
    url,
    rawText: true,
    headers: { "User-Agent": PHONE_UA, Accept: "text/html", "Accept-Language": "en-US,en;q=0.9" },
  }, "SnackVideo");
  const page = typeof html === "string" ? html : html?.body;
  const video = parseVideoObjects(page)[0];
  if (!video) throw new Error("SnackVideo did not return this clip's page.");

  const thumb = Array.isArray(video.thumbnailUrl) ? video.thumbnailUrl[0] : video.thumbnailUrl;
  const seconds = (video.duration || "").match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
  const duration = (Number(seconds?.[1] || 0) * 3600) + (Number(seconds?.[2] || 0) * 60) + Number(seconds?.[3] || 0);
  const author = typeof video.creator === "string" ? video.creator : video.creator?.name || "SnackVideo";

  return {
    platform: "snackvideo",
    title: (video.name || "SnackVideo Clip").trim(),
    author,
    thumbnail: thumb || "",
    duration,
    formats: [{ id: "snack_video", label: "Video (MP4)", quality: "MP4", type: "video", ext: "mp4", url: video.contentUrl }],
    photos: [],
  };
}

export function scrapeSnackVideoSafe(url, fetchClient) {
  return firstSuccess([["SnackVideo", () => scrapeSnackVideo(url, fetchClient)]], "SnackVideo");
}
