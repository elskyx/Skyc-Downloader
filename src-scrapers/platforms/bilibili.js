// src-scrapers/platforms/bilibili.js
import { CLIENT_UA, fetchJson, fetchPageWithUrl, finalError } from "../lib/http.js";
import { withRetry } from "../lib/retry.js";

const BVID = /(?:\/|bvid=)(BV[a-zA-Z0-9]+)/i;
const AVID = /\/av(\d+)/i;

async function videoQuery(input, fetchClient) {
  let bvid = input.href.match(BVID)?.[1];
  const avid = input.href.match(AVID)?.[1];
  if (!bvid && !avid && /(^|\.)b23\.tv$/.test(input.hostname)) {
    const page = await fetchPageWithUrl(fetchClient, input.href, "Bilibili");
    bvid = page.url.match(BVID)?.[1] || page.html.match(/"bvid":"(BV[a-zA-Z0-9]+)"/)?.[1] || page.html.match(BVID)?.[1];
  }
  if (bvid) return { bvid };
  if (avid) return { aid: avid };
  throw finalError("Use the full Bilibili video link with its BV identifier.");
}

export async function scrapeBilibili(url, fetchClient) {
  return withRetry(async () => {
    const input = new URL(url);
    // A copied browser User-Agent gets HTTP 412 from this API.
    const headers = { "User-Agent": CLIENT_UA, Referer: "https://www.bilibili.com/" };
    const identity = await videoQuery(input, fetchClient);
    const metadata = await fetchJson(fetchClient,
      "https://api.bilibili.com/x/web-interface/view?" + new URLSearchParams(identity), "Bilibili", headers);
    if (metadata?.code) throw finalError("Bilibili does not show this video. It may be deleted, private or limited to some regions.");
    const video = metadata?.data;
    const pageNumber = Number(input.searchParams.get("p") ?? 1);
    const part = video?.pages?.find(page => page.page === pageNumber);
    const cid = part?.cid ?? (pageNumber === 1 ? video?.cid : null);
    if (!cid) throw new Error("Bilibili did not return the requested video part.");

    // Only one complete MP4 can go straight to the single-file downloader. The
    // html5 variant is that file, and its host asks for no Referer.
    const playback = await fetchJson(fetchClient, "https://api.bilibili.com/x/player/playurl?" + new URLSearchParams({
      ...(identity.bvid ? { bvid: identity.bvid } : { avid: identity.aid }),
      cid, qn: "80", fnval: "1", otype: "json", platform: "html5", high_quality: "1",
    }), "Bilibili player", headers);
    const stream = playback?.data;
    if (!Array.isArray(stream?.durl) || stream.durl.length !== 1) {
      throw new Error("Bilibili did not provide a single downloadable video.");
    }
    const mediaUrl = stream.durl[0]?.url;
    if (!/^https?:\/\//i.test(mediaUrl)) throw new Error("Invalid Bilibili video link.");
    const path = new URL(mediaUrl).pathname;
    if (stream.format ? !/mp4/i.test(stream.format) : !/\.mp4$/i.test(path)) {
      throw new Error("Bilibili did not return an MP4 stream.");
    }

    const index = stream.accept_quality?.indexOf(stream.quality) ?? -1;
    const quality = stream.accept_description?.[index] || "MP4";
    const title = pageNumber === 1 ? video.title : part.part || video.title;
    return {
      platform: "bilibili",
      title: title || "Bilibili Video",
      author: video.owner?.name || "Bilibili Creator",
      thumbnail: (video.pic || "").replace(/^http:/, "https:"),
      duration: part?.duration || video.duration || 0,
      formats: [{ id: "bili_mp4", label: `Bilibili Video (${quality})`, quality, type: "video", ext: "mp4", url: mediaUrl }],
      photos: [],
    };
  }, { label: "Bilibili" });
}
