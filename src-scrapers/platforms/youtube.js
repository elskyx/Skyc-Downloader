// src-scrapers/platforms/youtube.js
// YouTube asks automated clients to sign in, so Skyc does not read the player.
// Analysis uses the official oEmbed data. The file itself comes from the user's
// own Cobalt instance or, without one, from a public converter.
import { CLIENT_UA, fetchJson, finalError } from "../lib/http.js";
import { withRetry } from "../lib/retry.js";

const CONVERTER = "https://hub.convert1s.com/api/download";
const VIDEO_ID = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|shorts\/|live\/|watch\?(?:[^#]*&)?v=))([\w-]{11})/i;

const FORMATS = [
  { token: "1080p", label: "Video (up to 1080p)", quality: "1080p", type: "video", ext: "mp4" },
  { token: "mp4", label: "Video (up to 720p)", quality: "720p", type: "video", ext: "mp4" },
  { token: "360p", label: "Video (up to 360p)", quality: "360p", type: "video", ext: "mp4" },
  { token: "mp3", label: "Audio Only (MP3 128kbps)", quality: "128kbps", type: "audio", ext: "mp3" },
];

const watchUrl = id => `https://www.youtube.com/watch?v=${id}`;

export async function scrapeYouTube(url, fetchClient) {
  const id = url.match(VIDEO_ID)?.[1];
  if (!id) throw new Error("Use the link of a YouTube video, short or live recording.");

  let info = {};
  try {
    info = await fetchJson(fetchClient, `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(id))}`, "YouTube");
  } catch (err) {
    // Videos with embedding turned off answer 401 and can still be saved.
    if (/\b(400|404)\b|not found/i.test(err?.message || "")) {
      throw finalError("This YouTube video is private or no longer exists.");
    }
    console.warn("[Skyc Scraper] YouTube details are unavailable:", err?.message || err);
  }

  return {
    platform: "youtube",
    title: info?.title || "YouTube Video",
    author: info?.author_name || "YouTube",
    thumbnail: info?.thumbnail_url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    duration: 0,
    formats: FORMATS.map(({ token, ...format }) => ({ id: `yt_${token}`, ...format, url: `youtube_resolve:${token}:${id}` })),
    photos: [],
  };
}

async function viaCobalt(instance, id, token, fetchClient) {
  const res = await fetchClient({
    method: "POST",
    url: instance.replace(/\/*$/, "/"),
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": CLIENT_UA },
    data: {
      url: watchUrl(id),
      videoQuality: token === "1080p" ? "1080" : token === "360p" ? "360" : "720",
      audioFormat: "mp3",
      downloadMode: token === "mp3" ? "audio" : "auto",
    },
  }, "Cobalt");
  if (!res?.url) throw new Error(res?.error?.code || "Cobalt returned no file.");
  return res.url;
}

async function viaConverter(id, token, fetchClient, { onProgress, isCancelled, wait }) {
  const quality = token === "mp4" ? "720p" : token;
  const job = await withRetry(() => fetchClient({
    method: "POST",
    url: CONVERTER,
    headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": CLIENT_UA },
    data: {
      url: watchUrl(id),
      output: token === "mp3" ? { type: "audio", format: "mp3" } : { type: "video", format: "mp4", quality },
      ...(token === "mp3" && { audio: { bitrate: "128k" } }),
    },
  }, "YouTube converter"), { label: "YouTube converter" });
  if (!job?.statusUrl) throw new Error(job?.error?.message || "the converter did not accept this video");

  const note = job.qualityChanged && job.selectedQuality ? `Best available is ${job.selectedQuality}` : "Preparing file";
  const deadline = Date.now() + 5 * 60_000;
  let misses = 0;
  while (Date.now() < deadline) {
    await wait(1500);
    if (isCancelled()) throw new Error("Download cancelled");
    let state;
    try {
      state = await fetchJson(fetchClient, job.statusUrl, "YouTube converter");
      misses = 0;
    } catch (err) {
      // The conversion goes on while the connection drops for a moment.
      if (++misses === 4) throw err;
      continue;
    }
    if (state?.downloadUrl) return state.downloadUrl;
    if (/fail|error/i.test(state?.status || "")) throw new Error(state.error?.message || state.message || "the conversion failed");
    onProgress(Math.min(95, 20 + Math.round((state?.progress || 0) * 0.75)), note);
  }
  throw new Error("the conversion took longer than five minutes");
}

/** Turns a youtube_resolve:<format>:<id> token into a direct file link. */
export async function resolveYouTube(token, fetchClient, {
  onProgress = () => {}, isCancelled = () => false, cobaltUrl = "",
  wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  const [, format = "mp4", id = ""] = token.split(":");
  if (!/^[\w-]{11}$/.test(id)) throw new Error("Invalid YouTube link. Analyze it again.");

  const reasons = [];
  if (/^https?:\/\//i.test(cobaltUrl)) {
    onProgress(10, "Asking your Cobalt instance");
    try {
      return await viaCobalt(cobaltUrl, id, format, fetchClient);
    } catch (err) {
      reasons.push(`Cobalt: ${err?.message || err}`);
    }
  }
  onProgress(15, "Preparing file");
  try {
    return await viaConverter(id, format, fetchClient, { onProgress, isCancelled, wait });
  } catch (err) {
    if (isCancelled()) throw err;
    reasons.push(err?.message || String(err));
  }
  throw new Error(`YouTube file is not available right now (${reasons.join("; ")}). Try again later or set your own Cobalt instance.`);
}
