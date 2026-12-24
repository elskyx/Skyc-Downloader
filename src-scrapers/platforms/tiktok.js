// src-scrapers/platforms/tiktok.js
// TikTok only plays its own files with a session cookie, so the direct links
// come from TikWM, with ssstik as the second source.
import { detectPlatform } from "../../public/js/utils/urlUtils.js";
import { fetchJson } from "../lib/http.js";
import { firstSuccess } from "../lib/retry.js";

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const TIKWM = "https://www.tikwm.com";

/** Also used for Douyin links. */
export async function viaTikWM(url, fetchClient) {
  const res = await fetchJson(fetchClient, `${TIKWM}/api/?hd=1&url=${encodeURIComponent(url)}`, "TikWM");
  const post = res?.data;
  if (res?.code !== 0 || !post) throw new Error(res?.msg || "TikWM rejected the link.");

  const link = path => (path ? new URL(path, TIKWM).href : "");
  // TikWM's own link picks a TikTok server on every request. The direct link is
  // tied to one server, and some of those send 20 filler bytes as the video.
  const ownLinks = detectPlatform(url) === "tiktok" && /^\d+$/.test(post.id);
  const video = name => (ownLinks && post[name] ? `${TIKWM}/video/media/${name}/${post.id}.mp4` : link(post[name]));
  const photos = (Array.isArray(post.images) ? post.images : []).filter(Boolean).map((image, i) => ({
    id: `photo_${i + 1}`, label: `Photo ${i + 1}`, url: link(image), ext: "jpg", type: "photo",
  }));

  const formats = [];
  // For photo posts "play" is the soundtrack, not a video.
  if (!photos.length) {
    const hd = video("hdplay");
    const sd = post.play !== post.hdplay && video("play");
    if (hd) formats.push({ id: "hd_nowm", label: "HD Video (No Watermark)", quality: "HD", type: "video", ext: "mp4", url: hd });
    if (sd) formats.push({ id: "sd_nowm", label: "Video (No Watermark)", quality: "Standard", type: "video", ext: "mp4", url: sd });
  }
  const music = link(post.music || post.music_info?.play);
  if (music) formats.push({ id: "audio_mp3", label: "Original Audio (MP3)", quality: "MP3", type: "audio", ext: "mp3", url: music });

  return {
    platform: "tiktok",
    title: post.title || "TikTok Media",
    author: post.author?.nickname || post.author?.unique_id || "TikTok User",
    authorAvatar: link(post.author?.avatar),
    thumbnail: link(post.cover) || photos[0]?.url || "",
    duration: post.duration || 0,
    formats,
    photos,
  };
}

async function viaSsstik(url, fetchClient) {
  const html = await fetchClient({
    method: "POST",
    url: "https://ssstik.io/abc?url=dl",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "User-Agent": CHROME_UA,
      Referer: "https://ssstik.io/en",
      Origin: "https://ssstik.io",
    },
    data: { id: url, locale: "en", tt: "bXNj" },
    rawText: true,
  }, "Ssstik");

  const links = [...String(html).matchAll(/href="(https:\/\/[^"]*(?:tikcdn|snapcdn)[^"]*)"/gi)]
    .map(match => match[1].replace(/&amp;/g, "&"));
  if (!links.length) throw new Error("Ssstik returned no download links.");

  return {
    platform: "tiktok",
    title: "TikTok Video",
    author: "TikTok User",
    thumbnail: "",
    duration: 0,
    formats: [{ id: "ssstik_1", label: "Video (No Watermark)", quality: "HD", type: "video", ext: "mp4", url: links[0] }],
    photos: [],
  };
}

export async function scrapeTikTok(url, fetchClient) {
  return firstSuccess([
    ["tikwm", () => viaTikWM(url, fetchClient)],
    ["ssstik", () => viaSsstik(url, fetchClient)],
  ], "TikTok");
}
