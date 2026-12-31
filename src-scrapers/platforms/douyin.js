// src-scrapers/platforms/douyin.js
import { fetchPage, finalError, PHONE_UA } from "../lib/http.js";
import { findObject } from "../lib/html.js";
import { firstSuccess } from "../lib/retry.js";
import { viaTikWM } from "./tiktok.js";

/** Douyin's own share page, the one phones open from the "Share" button. */
async function viaSharePage(url, fetchClient) {
  const id = url.match(/(?:\/(?:video|note|slides)\/|[?&](?:modal_id|aweme_id)=)(\d+)/)?.[1];
  // Short v.douyin.com links redirect to the same share page.
  const page = id ? `https://www.iesdouyin.com/share/video/${id}/` : url;
  const html = await fetchPage(fetchClient, page, "Douyin", { "User-Agent": PHONE_UA });
  const state = html.match(/window\._ROUTER_DATA\s*=\s*(\{[\s\S]*?\})\s*<\/script>/)?.[1];
  if (!state) throw new Error("Douyin did not return the share page.");

  const info = findObject(JSON.parse(state), node => Array.isArray(node.item_list));
  const post = info?.item_list[0];
  if (!post) {
    const reason = info?.filter_list?.[0]?.detail_msg;
    if (reason) throw finalError(`Douyin does not show this post: ${reason}`);
    throw new Error("Douyin returned no post data.");
  }

  const photos = (post.images || []).map((image, i) => ({
    id: `photo_${i + 1}`, label: `Photo ${i + 1}`, url: image?.url_list?.[0], ext: "jpg", type: "photo",
  })).filter(photo => photo.url);

  const formats = [];
  // For photo posts the "video" is only the soundtrack.
  const play = photos.length ? "" : post.video?.play_addr?.url_list?.[0];
  if (play) {
    const normalized = play.startsWith("//") ? `https:${play}` : play;
    for (const [ratio, label] of [["1080p", "Video 1080p (No Watermark)"], ["720p", "Video 720p (No Watermark)"]]) {
      const link = new URL(normalized.replace("/playwm/", "/play/"));
      link.searchParams.set("ratio", ratio);
      formats.push({ id: `douyin_${ratio}`, label, quality: ratio, type: "video", ext: "mp4", url: link.href });
    }
  }
  const music = post.music?.play_url?.url_list?.[0];
  if (music) formats.push({ id: "audio_mp3", label: "Original Audio (MP3)", quality: "MP3", type: "audio", ext: "mp3", url: music });

  return {
    platform: "douyin",
    title: post.desc?.trim() || "Douyin Video",
    author: post.author?.nickname || "Douyin User",
    thumbnail: post.video?.cover?.url_list?.[0] || photos[0]?.url || "",
    duration: Math.round((post.video?.duration || 0) / 1000),
    formats,
    photos,
  };
}

export async function scrapeDouyin(url, fetchClient) {
  return firstSuccess([
    ["douyin", () => viaSharePage(url, fetchClient)],
    ["tikwm", async () => ({ ...await viaTikWM(url, fetchClient), platform: "douyin" })],
  ], "Douyin");
}
