// Live smoke tests for the new platforms. These deliberately use public links
// and inspect the first bytes, so a mock fixture cannot make them pass.
import test from "node:test";
import assert from "node:assert/strict";
import { extractMedia, checkMediaFile } from "../src-scrapers/index.js";

const PUBLIC = {
  twitch: "https://clips.twitch.tv/SmokyFragileFoxRedCoat-MRH2eCK-8aE8xUzd",
  dailymotion: "https://www.dailymotion.com/video/xc0in3m",
  snackvideo: "https://snackvideo.com/@marimatos561/video/5217288797796877577",
};
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

async function liveFetch(options, name = "Live test") {
  const method = (options.method || (options.data ? "POST" : "GET")).toUpperCase();
  const headers = { "User-Agent": UA, ...options.headers };
  const response = await fetch(options.url, {
    method,
    headers,
    body: method === "GET" ? undefined : (typeof options.data === "string" ? options.data : JSON.stringify(options.data)),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${name} HTTP ${response.status}`);
  return options.rawText ? await response.text() : await response.json();
}

async function firstBytes(url, headers = {}) {
  const response = await fetch(url, {
    headers: { Range: "bytes=0-511", "User-Agent": UA, ...headers },
    signal: AbortSignal.timeout(30000),
  });
  assert.ok(response.ok, `media GET returned HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.ok(bytes.length >= 16, `received too few bytes (${bytes.length})`);
  return { bytes, mime: response.headers.get("content-type") || "" };
}

test("LIVE Twitch public clip resolves and returned MP4 bytes are valid", async () => {
  const media = await extractMedia(PUBLIC.twitch, liveFetch);
  assert.equal(media.platform, "twitch");
  assert.ok(media.formats.length, "Twitch has no video quality options");
  const sample = await firstBytes(media.formats[0].url, { Origin: "https://www.twitch.tv", Referer: "https://www.twitch.tv/" });
  assert.equal(checkMediaFile(sample.bytes, { kind: "video", ext: "mp4", mime: sample.mime }), "mp4");
  console.log(`LIVE Twitch: ${media.title} — ${media.formats[0].quality}; HTTP bytes verified (${sample.mime}).`);
});

test("LIVE Dailymotion public video resolves and its preview JPEG bytes are valid", async () => {
  const media = await extractMedia(PUBLIC.dailymotion, liveFetch);
  assert.equal(media.platform, "dailymotion");
  assert.ok(media.photos.length, "Dailymotion has no preview image");
  const sample = await firstBytes(media.photos[0].url);
  assert.equal(checkMediaFile(sample.bytes, { kind: "photo", ext: "jpg", mime: sample.mime }), "jpg");
  console.log(`LIVE Dailymotion: ${media.title} — preview verified (${sample.mime}); video stream metadata is HLS, not claimed as MP4.`);
});

test("LIVE SnackVideo public clip resolves and returned MP4 bytes are valid", async () => {
  const media = await extractMedia(PUBLIC.snackvideo, liveFetch);
  assert.equal(media.platform, "snackvideo");
  assert.ok(media.formats.length, "SnackVideo has no video option");
  const sample = await firstBytes(media.formats[0].url, { Referer: "https://snackvideo.com/" });
  assert.equal(checkMediaFile(sample.bytes, { kind: "video", ext: "mp4", mime: sample.mime }), "mp4");
  console.log(`LIVE SnackVideo: ${media.title} — MP4 bytes verified (${sample.mime}).`);
});
