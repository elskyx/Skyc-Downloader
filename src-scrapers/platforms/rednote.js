// src-scrapers/platforms/rednote.js
import { fetchPage, finalError, PHONE_UA } from "../lib/http.js";
import { findObject } from "../lib/html.js";
import { firstSuccess } from "../lib/retry.js";
import { responseHtml } from "./responseHtml.js";

const isWeb = url => /^https?:\/\//i.test(url || "");
const isNote = node => (Array.isArray(node.imageList) && node.imageList.length > 0) || Boolean(node.video?.media?.stream);

/** RedNote's own share page. It works while the link's xsec_token is valid. */
async function viaSharePage(url, fetchClient) {
  const html = await fetchPage(fetchClient, url, "RedNote", { "User-Agent": PHONE_UA });
  const state = html.match(/__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/)?.[1];
  // The state is a JavaScript literal: "undefined" is its only non-JSON value.
  const data = state && JSON.parse(state.replace(/([:[,]\s*)undefined(?=\s*[,}\]])/g, "$1null"));
  const note = findObject(data, isNote);
  if (!note) {
    throw finalError("RedNote did not show this note. Copy a fresh link with the Share button, because older links expire.");
  }

  const streams = note.video?.media?.stream || {};
  const videos = ["h264", "h265", "av1", "h266"].flatMap(codec => streams[codec] || [])
    .map(stream => ({ ...stream, url: [stream.masterUrl, ...(stream.backupUrls || [])].find(isWeb) }))
    .filter(stream => stream.url);
  const best = videos[0];
  const images = (note.imageList || []).map(image =>
    [image.urlDefault, image.url, image.infoList?.at(-1)?.url, image.urlPre].find(isWeb)).filter(Boolean);
  const secure = link => link.replace(/^http:/, "https:");

  return {
    platform: "rednote",
    title: note.title || note.desc?.split("\n")[0].slice(0, 90) || "RedNote Note",
    author: note.user?.nickname || note.user?.nickName || "RedNote Creator",
    thumbnail: images[0] ? secure(images[0]) : "",
    duration: Math.round((best?.duration || 0) / 1000),
    formats: best ? [{
      id: "rednote_video",
      label: "RedNote Video (MP4)",
      quality: best.height ? `${Math.min(best.width, best.height)}p` : "Original",
      type: "video",
      ext: "mp4",
      url: secure(best.url),
    }] : [],
    // For video notes the only image is the cover.
    photos: best ? [] : images.map((image, i) => ({
      id: `rednote_p${i + 1}`, label: `Photo ${i + 1}`, url: secure(image), ext: "jpg", type: "photo",
    })),
  };
}

async function viaDlPanda(url, fetchClient) {
  const html = responseHtml(await fetchClient({
    method: "POST",
    rawText: true,
    url: "https://dlpanda.com/id/rednote",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: "https://dlpanda.com/" },
    data: { url },
  }, "DLPandaRedNote"));
  const video = html.match(/href="([^"]*(?:sns-video|\.mp4)[^"]*)"/i)?.[1];
  const images = [...html.matchAll(/<img[^>]+src="([^">]+(?:sns-webpic|ci\.xiaohongshu\.com)[^">]*)"/gi)].map(match => match[1]);
  if (!video && !images.length) throw new Error("DLPanda returned no media.");

  return {
    platform: "rednote",
    title: "RedNote Note",
    author: "RedNote Creator",
    thumbnail: images[0] || "",
    duration: 0,
    formats: video ? [{ id: "rednote_video", label: "RedNote Video (MP4)", quality: "Original", type: "video", ext: "mp4", url: video }] : [],
    photos: video ? [] : images.map((image, i) => ({ id: `rednote_p${i + 1}`, label: `Photo ${i + 1}`, url: image, ext: "jpg", type: "photo" })),
  };
}

export async function scrapeRedNote(url, fetchClient) {
  let expired;
  return firstSuccess([
    ["rednote", async () => {
      try {
        return await viaSharePage(url, fetchClient);
      } catch (err) {
        if (!err.final) throw err;
        expired = err;
        return null;
      }
    }],
    ["dlpanda", () => viaDlPanda(url, fetchClient)],
  ], "RedNote").catch(err => { throw expired || err; });
}
