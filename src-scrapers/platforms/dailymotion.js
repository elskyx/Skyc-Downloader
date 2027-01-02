// src-scrapers/platforms/dailymotion.js
// Dailymotion's public player metadata is readable without an account. Public
// videos may expose only an HLS manifest (not a downloadable MP4); Skyc's
// media checker intentionally rejects playlists, so this scraper offers the
// public thumbnail as a preview/save option rather than pretending HLS is MP4.
import { fetchJson, finalError } from "../lib/http.js";

const VIDEO_ID = /(?:dailymotion\.com\/(?:video|embed\/video)\/)([a-z0-9]+)/i;

export async function scrapeDailymotion(url, fetchClient) {
  const id = url.match(VIDEO_ID)?.[1];
  if (!id) throw new Error("Use a public Dailymotion video link, for example dailymotion.com/video/xc0in3m.");

  const data = await fetchJson(fetchClient, `https://www.dailymotion.com/player/metadata/video/${id}`, "Dailymotion");
  if (!data || data.error || data.id !== id) {
    throw finalError("This Dailymotion video is unavailable, private, or restricted.");
  }
  const thumbnail = data.thumbnails?.["720"] || data.thumbnails?.["480"] || data.thumbnail_url || "";
  if (!thumbnail) throw finalError("Dailymotion did not provide a public video preview.");

  return {
    platform: "dailymotion",
    title: data.title || "Dailymotion Video",
    author: data.owner?.screenname || data.channel || "Dailymotion",
    thumbnail,
    duration: Math.round(Number(data.duration) || 0),
    formats: [],
    photos: [{ id: `dailymotion_preview_${id}`, label: "Video preview (thumbnail)", url: thumbnail, ext: "jpg", type: "photo" }],
  };
}
