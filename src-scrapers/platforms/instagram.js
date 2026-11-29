// src-scrapers/platforms/instagram.js
// Instagram: FastDL token-gated extractor first (works for posts, carousels and
// reels), public embed metadata second, oEmbed last. The old snapinsta/fastdl.app
// hosts are dead (NXDOMAIN) and are gone on purpose.

import { searchTokenHost } from "../lib/tokenHost.js";
import { firstSuccess } from "../lib/retry.js";

const UA_MOBILE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

function shortcodeOf(url) {
  const m = String(url).match(/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : "";
}

function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));
}

async function viaFastDl(url, fetchClient) {
  const data = await searchTokenHost(fetchClient, "instagram", url);
  if (data.formats.length || data.photos.length) return data;
  throw new Error("FastDL returned an empty media list.");
}

async function viaEmbed(url, fetchClient) {
  const code = shortcodeOf(url);
  if (!code) throw new Error("Not an Instagram post URL.");

  const res = await fetchClient(
    {
      url: `https://www.instagram.com/p/${code}/embed/captioned/`,
      method: "GET",
      headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": UA_MOBILE },
      expectHtml: true,
      rawText: true,
    },
    "Instagram Embed"
  );
  const html = typeof res === "string" ? res : res?.data || "";
  if (!html || html.length < 2000) throw new Error("Instagram embed page came back empty.");

  const stripped = decodeEntities(html.replace(/\\\//g, "/"));

  const caption = decodeEntities(
    (stripped.match(/"(?:edge_media_to_caption|accessibility_caption)"[\s\S]{0,400}?"text":"([\s\S]*?)"/) || [])[1] || ""
  ).replace(/\\n/g, " ").trim();

  const images = [];
  for (const m of stripped.matchAll(/https:\/\/[a-z0-9.-]*cdninstagram\.com\/v\/[^"'\s\\]+\.(?:jpg|jpeg|webp)/gi)) {
    const u = m[0].replace(/&amp;/g, "&");
    if (images.includes(u)) continue;
    if (/s150x150|s240x240|s320x320/.test(u)) continue;
    images.push(u);
  }

  const videos = [];
  for (const m of stripped.matchAll(/https:\/\/[a-z0-9.-]*(?:cdninstagram|fbcdn)\.(?:com|net)\/v\/[^"'\s\\]+\.mp4[^"'\s\\]*/gi)) {
    const u = m[0].replace(/&amp;/g, "&");
    if (!videos.includes(u)) videos.push(u);
  }

  if (!images.length && !videos.length) throw new Error("No media found in the Instagram embed page.");

  const formats = videos.map((u, i) => ({
    id: `ig_video_${i + 1}`,
    label: `Instagram Video ${i + 1}`,
    quality: "HD",
    type: "video",
    ext: "mp4",
    url: u,
  }));

  const photos = images.map((u, i) => ({
    id: `ig_photo_${i + 1}`,
    label: `Photo ${i + 1}`,
    url: u,
    ext: "jpg",
    type: "photo",
  }));

  return {
    platform: "instagram",
    title: caption.slice(0, 90) || "Instagram Media",
    author: "Instagram Creator",
    thumbnail: photos[0]?.url || "",
    duration: 0,
    formats,
    photos,
    hasPdfOption: photos.length > 1,
  };
}

async function viaOEmbed(url, fetchClient) {
  const res = await fetchClient(
    {
      url: `https://www.instagram.com/api/v1/oembed/?url=${encodeURIComponent(url)}`,
      method: "GET",
      headers: { "x-ig-app-id": "936619743392459" },
    },
    "Instagram oEmbed"
  );

  const data = typeof res === "string" ? JSON.parse(res) : res;
  if (!data?.thumbnail_url) throw new Error("oEmbed gave no thumbnail.");

  return {
    platform: "instagram",
    title: String(data.title || "Instagram Media").slice(0, 90),
    author: data.author_name ? `@${data.author_name}` : "Instagram Creator",
    thumbnail: data.thumbnail_url,
    duration: 0,
    formats: [
      {
        id: "ig_preview",
        label: "Preview Image (post media blocked)",
        quality: "Preview",
        type: "photo",
        ext: "jpg",
        url: data.thumbnail_url,
      },
    ],
    photos: [
      { id: "ig_photo_1", label: "Preview Image", url: data.thumbnail_url, ext: "jpg", type: "photo" },
    ],
    hasPdfOption: false,
    partial: true,
  };
}

export async function scrapeInstagram(url, fetchClient) {
  return firstSuccess(
    [
      ["fastdl", () => viaFastDl(url, fetchClient)],
      ["embed", () => viaEmbed(url, fetchClient)],
      ["oembed", () => viaOEmbed(url, fetchClient)],
    ],
    "Instagram"
  );
}
