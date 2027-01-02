import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkMediaFile, detectPlatform, extractMedia, resolveMedia } from "../src-scrapers/index.js";

const pageData = value => `<script type="application/json" data-sjs>${JSON.stringify(value)}</script>`;

test("Threads reads the requested post from both official domains and rejects lookalikes", async () => {
  const other = { code: "zzz", image_versions2: { candidates: [{ url: "https://example.org/other.jpg" }] } };
  const post = { code: "abc", user: { username: "sample" }, image_versions2: { candidates: [
    { url: "https://example.org/small.jpg", width: 320, height: 320 },
    { url: "https://example.org/large.jpg", width: 1080, height: 1080 },
  ] } };
  for (const domain of ["threads.com", "threads.net"]) {
    const result = await extractMedia(`https://www.${domain}/@sample/post/abc`, async () => pageData({ list: [other, { post }] }));
    assert.equal(result.platform, "threads");
    assert.deepEqual(result.photos.map(photo => photo.url), ["https://example.org/large.jpg"]);
  }
  assert.equal(detectPlatform("https://notthreads.com/"), "generic");
  assert.equal(detectPlatform("https://threads.com.example.org/"), "generic");
});

test("Threads names a post without media instead of offering an empty download", async () => {
  const post = { code: "abc", image_versions2: { candidates: [] }, video_versions: [] };
  await assert.rejects(extractMedia("https://threads.com/@sample/post/abc", async () => pageData(post)), /no photo or video/);
});

test("Facebook picks the requested video, not a related one", async () => {
  const video = (id, url) => ({ id, browser_native_hd_url: url, browser_native_sd_url: null });
  const html = pageData([video("999999999", "https://example.org/related.mp4"), video("123456789", "https://example.org/wanted.mp4")]);
  const result = await extractMedia("https://www.facebook.com/reel/123456789", async () => html);
  assert.deepEqual(result.formats.map(format => format.url), ["https://example.org/wanted.mp4"]);
});

test("X lists MP4 files from the highest bitrate down and skips playlists", async () => {
  const file = (size, bitrate) => ({ container: "mp4", bitrate, url: `https://video.example.org/vid/${size}/a.mp4` });
  const formats = [{ container: "m3u8", url: "https://video.example.org/a.m3u8" }, file("640x360", 8), file("1920x1080", 99)];
  const result = await extractMedia("https://x.com/a/status/123", async () => ({ tweet: { text: "Demo", media: { videos: [{ formats }] } } }));
  assert.deepEqual(result.formats.map(format => format.quality), ["1080p", "360p"]);
});

test("YouTube reports a removed video early and resolves files through the converter", async () => {
  const id = "abcdefghijk";
  await assert.rejects(extractMedia(`https://youtu.be/${id}`, async () => { throw new Error("YouTube answered HTTP 404."); }), /no longer exists/);
  const replies = [{ statusUrl: "https://example.org/job" }, { status: "pending", progress: 50 }, { status: "completed", downloadUrl: "https://example.org/file.mp3" }];
  const link = await resolveMedia(`youtube_resolve:mp3:${id}`, async () => replies.shift(), { wait: async () => {} });
  assert.equal(link, "https://example.org/file.mp3");
});

test("every media signature is judged as the shared table says", () => {
  const rows = fs.readFileSync(new URL("./fixtures/media-signatures.tsv", import.meta.url), "utf8").trim().split(/\r?\n/).slice(1);
  assert.ok(rows.length > 40);
  for (const row of rows) {
    const [hex, mime, kind, ext, expected] = row.split("\t");
    const check = () => checkMediaFile(Buffer.from(hex, "hex"), { kind, ext, mime });
    if (expected === "REJECT") assert.throws(check, undefined, row);
    else assert.equal(check(), expected, row);
  }
});

const sample = "https://www.bilibili.com/video/BV1example/";
const mp4 = "https://example.org/media.mp4?lang=en";
const metadata = { data: { title: "Demo", cid: 10, pages: [{ page: 2, cid: 20, part: "Second" }] } };

test("Bilibili resolves the selected part and returns the stream, not the API URL", async () => {
  const seen = [];
  const result = await extractMedia(sample + "?p=2", async request => {
    seen.push(new URL(request.url));
    if (seen.length === 1) return metadata;
    return { data: {
      quality: 64, accept_quality: [80, 64], accept_description: ["1080p", "720p"],
      format: "mp4", durl: [{ url: mp4 }],
    } };
  });
  assert.equal(seen.length, 2);
  assert.equal(seen[1].pathname, "/x/player/playurl");
  assert.equal(seen[1].searchParams.get("cid"), "20");
  assert.equal(result.formats[0].url, mp4);
  assert.equal(result.formats[0].quality, "720p");
  assert.equal(result.title, "Second");
});

test("Bilibili rejects missing, split and unsupported playback sources", async () => {
  for (const response of [
    { code: -1 },
    { data: { durl: [{ url: mp4 }, { url: mp4 }] } },
    { data: { format: "flv", durl: [{ url: "https://example.org/demo.flv" }] } },
    { data: { durl: [{ url: "https://example.org/player.json" }] } },
  ]) {
    await assert.rejects(extractMedia(sample, async request =>
      request.url.includes("/view?") ? metadata : response), /Bilibili/);
  }
});

test("Twitch accepts both clip URL shapes and signs each quality link", async () => {
  for (const url of [
    "https://clips.twitch.tv/SmokyFragileFoxRedCoat-MRH2eCK-8aE8xUzd",
    "https://www.twitch.tv/somechannel/clip/SmokyFragileFoxRedCoat-MRH2eCK-8aE8xUzd",
  ]) {
    const media = await extractMedia(url, async ({ data }, name) => {
      assert.equal(name, "Twitch");
      assert.equal(data.variables.slug, "SmokyFragileFoxRedCoat-MRH2eCK-8aE8xUzd");
      return [{ data: { clip: {
        slug: data.variables.slug, title: "Clip", durationSeconds: 5, thumbnailURL: "https://cdn.example.org/t.jpg",
        videoQualities: [{ quality: "720", sourceURL: "https://cdn.example.org/720.mp4" }],
        playbackAccessToken: { value: "tok", signature: "sig" },
      } } }];
    });
    assert.equal(media.platform, "twitch");
    assert.equal(media.formats[0].url, "https://cdn.example.org/720.mp4?sig=sig&token=tok");
  }
});

test("Twitch reports a deleted clip instead of an empty download", async () => {
  await assert.rejects(extractMedia("https://clips.twitch.tv/MissingSlug", async () => ([
    { errors: [{ message: "Could not resolve clip" }] },
  ])), /unavailable or has been deleted/);
});

test("Dailymotion offers a preview and rejects unavailable videos", async () => {
  const media = await extractMedia("https://www.dailymotion.com/video/xc0in3m", async () => ({
    id: "xc0in3m", title: "Clip", duration: 60, owner: { screenname: "Owner" },
    thumbnails: { "720": "https://cdn.example.org/thumb.jpg" },
  }));
  assert.equal(media.platform, "dailymotion");
  assert.equal(media.photos[0].url, "https://cdn.example.org/thumb.jpg");
  await assert.rejects(extractMedia("https://www.dailymotion.com/video/xc0in3m", async () => ({
    error: { message: "not found" },
  })), /unavailable, private, or restricted/);
});

test("SnackVideo reads the VideoObject JSON-LD and rejects generic pages", async () => {
  const html = '<script type="application/ld+json">' + JSON.stringify({
    "@type": "VideoObject", name: "Clip", contentUrl: "https://cdn.example.org/clip.mp4",
    thumbnailUrl: ["https://cdn.example.org/cover.webp"], duration: "PT1M5S", creator: "Owner",
  }) + "</script>";
  const media = await extractMedia("https://snackvideo.com/@sample/video/123", async (request, name) => {
    assert.equal(name, "SnackVideo");
    assert.equal(request.rawText, true);
    return html;
  });
  assert.equal(media.duration, 65);
  assert.equal(media.formats[0].url, "https://cdn.example.org/clip.mp4");
  await assert.rejects(extractMedia("https://snackvideo.com/@sample/video/123", async () => "<title>SnackVideo</title>"));
});

test("Instagram embed extracts handle instead of profile URL", async () => {
  const html = '<div data-media-type="GraphImage">' +
    '<a class="UsernameText" href="https://www.instagram.com/demo_user/">demo_user</a>' +
    '<img class="EmbeddedMediaImage" src="https://cdn.example.org/photo.jpg" /></div>';
  const result = await extractMedia("https://www.instagram.com/p/AbC123/", async (req, name) => {
    if (name === "Instagram Embed") return html;
    throw new Error("blocked");
  });
  assert.equal(result.author, "@demo_user");
});

test("Pinterest decodes HTML entities in fallback metadata", async () => {
  const html = '<!doctype html><html><head>' +
    '<meta property="og:title" content="Cats &amp; Dogs | Pinterest" />' +
    '<meta property="og:video" content="https://v1.pinimg.com/videos/demo.mp4?a=1&amp;b=2" />' +
    '</head><body>' + ' '.repeat(120) + '</body></html>';
  const result = await extractMedia("https://www.pinterest.com/pin/123/", async () => html);
  assert.equal(result.title, "Cats & Dogs");
  assert.equal(result.formats[0].url, "https://v1.pinimg.com/videos/demo.mp4?a=1&b=2");
});

test("TeraBox flags executable files with a warning label", async () => {
  const result = await extractMedia("https://www.terabox.com/s/1abc", async () => ({
    files: [{ filename: "installer.exe", downloadUrl: "https://cdn.example.org/installer.exe", sizeFormatted: "4 MB" }],
  }));
  assert.match(result.formats[0].label, /Executable/);
  assert.ok(result.formats[0].warning);
});

test("FastDL refreshes rejected tokens and keeps CDN links with social domains in query params", async () => {
  let tokenRound = 0;
  let postCount = 0;
  const cdnUrl = "https://cdn.example.org/dl?ref=instagram.com&ok=1";
  const result = await extractMedia("https://www.instagram.com/p/Refresh1/", async (req, name) => {
    if (name === "Instagram") throw new Error("blocked");
    if (name === "FastDL" && req.method === "GET") {
      tokenRound += 1;
      return `<script>k_exp="${tokenRound}";k_token="tok${tokenRound}";</script>`;
    }
    if (name === "FastDL" && req.method === "POST") {
      postCount += 1;
      if (postCount === 2) return { status: "error", mess: "Token expired" };
      return {
        status: "ok",
        data: `<h3>Clip</h3><a href="${cdnUrl}">Download Video</a>`,
      };
    }
    throw new Error("unexpected");
  });
  assert.equal(result.formats[0].url, cdnUrl);
  // Second call reuses cached token, gets rejected, refreshes token, and succeeds.
  const second = await extractMedia("https://www.instagram.com/p/Refresh2/", async (req, name) => {
    if (name === "Instagram") throw new Error("blocked");
    if (name === "FastDL" && req.method === "GET") {
      tokenRound += 1;
      return `<script>k_exp="${tokenRound}";k_token="tok${tokenRound}";</script>`;
    }
    if (name === "FastDL" && req.method === "POST") {
      postCount += 1;
      if (postCount === 2) return { status: "error", mess: "Token expired" };
      return {
        status: "ok",
        data: `<h3>Clip 2</h3><a href="${cdnUrl}">Download Video</a>`,
      };
    }
    throw new Error("unexpected");
  });
  assert.equal(second.formats[0].url, cdnUrl);
  assert.equal(tokenRound, 2);
});

test("html attribute helper supports single-quoted attributes", async () => {
  const { attribute } = await import("../src-scrapers/lib/html.js");
  assert.equal(attribute("<a href='https://example.org/?a=1&amp;b=2'>x</a>", /<a[^>]*>/, "href"), "https://example.org/?a=1&b=2");
});
