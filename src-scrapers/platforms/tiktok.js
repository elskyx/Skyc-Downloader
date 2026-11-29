// src-scrapers/platforms/tiktok.js
// TikTok: TikFast token host first (no-watermark MP4 + MP3 + photo slides),
// TikWM JSON second, ssstik HTML last. All three are retried on 429 so a single
// rate-limit response no longer surfaces as "TikTok media could not be extracted".

import { searchTokenHost } from "../lib/tokenHost.js";
import { firstSuccess } from "../lib/retry.js";

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const absolute = (base, p) => (!p ? "" : p.startsWith("http") ? p : `${base}${p}`);

async function viaTikFast(url, fetchClient) {
  const data = await searchTokenHost(fetchClient, "tiktok", url);
  if (data.formats.length || data.photos.length) return data;
  throw new Error("TikFast returned an empty media list.");
}

async function viaTikWM(url, fetchClient) {
  const res = await fetchClient(
    {
      method: "POST",
      url: "https://www.tikwm.com/api/",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "User-Agent": CHROME_UA,
        Referer: "https://www.tikwm.com/",
        Origin: "https://www.tikwm.com",
      },
      data: { url, count: 12, cursor: 0, web: 1, hd: 1 },
    },
    "TikWM"
  );

  const d = res?.data;
  if (!d || res?.code !== 0) throw new Error(res?.msg || "TikWM rejected the link.");

  const base = "https://www.tikwm.com";
  const formats = [];

  const hd = absolute(base, d.hdplay);
  const sd = absolute(base, d.play);
  if (hd) {
    formats.push({ id: "hd_nowm", label: "HD Video (No Watermark)", quality: "1080p", type: "video", ext: "mp4", url: hd });
  }
  if (sd && sd !== hd) {
    formats.push({ id: "sd_nowm", label: "Video (No Watermark)", quality: "720p", type: "video", ext: "mp4", url: sd });
  }
  const music = absolute(base, d.music);
  if (music) {
    formats.push({ id: "audio_mp3", label: "Original Audio (MP3)", quality: "Audio 128kbps", type: "audio", ext: "mp3", url: music });
  }

  const photos = Array.isArray(d.images)
    ? d.images.map((u, i) => ({ id: `photo_${i + 1}`, label: `Photo ${i + 1}`, url: u, ext: "jpg", type: "photo" }))
    : [];

  if (!formats.length && !photos.length) throw new Error("TikWM returned no media.");

  return {
    platform: "tiktok",
    title: d.title || "TikTok Media",
    author: d.author?.nickname || d.author?.unique_id || "TikTok User",
    authorAvatar: d.author?.avatar || "",
    thumbnail: absolute(base, d.cover) || photos[0]?.url || "",
    duration: d.duration || 0,
    formats,
    photos,
    hasPdfOption: photos.length > 1,
  };
}

async function viaSsstik(url, fetchClient) {
  const res = await fetchClient(
    {
      method: "POST",
      url: "https://ssstik.io/abc?url=dl",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "User-Agent": CHROME_UA,
        Referer: "https://ssstik.io/en",
        Origin: "https://ssstik.io",
      },
      data: { id: url, locale: "en", tt: "bXNj" },
      expectHtml: true,
      rawText: true,
    },
    "Ssstik"
  );

  const html = typeof res === "string" ? res : "";
  const links = [...html.matchAll(/href="(https:\/\/[^"]*(?:tikcdn|snapcdn)[^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
  if (!links.length) throw new Error("Ssstik returned no download links.");

  const formats = links.map((u, i) => ({
    id: `ssstik_${i + 1}`,
    label: i === 0 ? "Video (No Watermark)" : `Video ${i + 1}`,
    quality: "HD",
    type: "video",
    ext: "mp4",
    url: u,
  }));

  return {
    platform: "tiktok",
    title: "TikTok Video",
    author: "TikTok User",
    thumbnail: "",
    duration: 0,
    formats,
    photos: [],
    hasPdfOption: false,
  };
}

export async function scrapeTikTok(url, fetchClient) {
  return firstSuccess(
    [
      ["tikfast", () => viaTikFast(url, fetchClient)],
      ["tikwm", () => viaTikWM(url, fetchClient)],
      ["ssstik", () => viaSsstik(url, fetchClient)],
    ],
    "TikTok"
  );
}
