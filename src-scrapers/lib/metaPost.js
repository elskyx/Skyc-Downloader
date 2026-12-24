// src-scrapers/lib/metaPost.js
// Instagram and Threads describe a public post with the same JSON fields.
import { findInPageData } from "./html.js";
import { numberedTitle } from "./http.js";

const isWeb = url => /^https?:\/\//i.test(url || "");
const area = image => (image.width || 0) * (image.height || 0);

export function findPost(html, code) {
  return findInPageData(html, code, item => item.code === code &&
    ("image_versions2" in item || "video_versions" in item || "carousel_media" in item));
}

function largestImage(item) {
  const images = (item.image_versions2?.candidates || []).filter(image => isWeb(image.url));
  // Without dimensions the platform lists the original first.
  return images.reduce((best, image) => (area(image) > area(best) ? image : best), images[0] || {}).url || "";
}

/** Turns a post into Skyc options. Returns null for posts without media. */
export function describePost(post, platform, fallbackTitle) {
  const items = post.carousel_media?.length ? post.carousel_media : [post];
  const title = (post.caption?.text || "").split("\n")[0].trim().slice(0, 90) || fallbackTitle;
  const formats = [];
  const photos = [];
  const videoCount = items.filter(item => isWeb(item.video_versions?.[0]?.url)).length;

  for (const item of items) {
    const videos = (item.video_versions || []).filter(video => isWeb(video.url));
    if (videos.length) {
      const best = videos.reduce((a, b) => (area(b) > area(a) ? b : a));
      const number = formats.length + 1;
      formats.push({
        id: `${platform}_video_${number}`,
        label: videoCount > 1 ? `Video ${number}` : "Video (MP4)",
        quality: best.height ? `${Math.min(best.width, best.height)}p` : "Original",
        type: "video",
        ext: "mp4",
        url: best.url,
        ...(videoCount > 1 && { title: numberedTitle(title, `video ${number}`) }),
      });
      continue;
    }
    const url = largestImage(item);
    if (url) photos.push({ id: `${platform}_photo_${photos.length + 1}`, label: `Photo ${photos.length + 1}`, url, ext: "jpg", type: "photo" });
  }
  if (!formats.length && !photos.length) return null;

  return {
    platform,
    title,
    author: post.user?.username ? `@${post.user.username}` : "",
    thumbnail: largestImage(items[0]) || photos[0]?.url || "",
    duration: Math.round(post.video_duration || 0),
    formats,
    photos,
  };
}
