// Every platform against a small invented copy of what its source answers.
// Whether the real sites still answer that way is what scripts/check-platforms.mjs tells.
import test from "node:test";
import assert from "node:assert/strict";
import { extractMedia, PLATFORM_REGISTRY } from "../src-scrapers/index.js";

const page = value => `<script type="application/json">${JSON.stringify(value)}</script>`;
const attribute = value => JSON.stringify(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
const image = (name, width = 1080) => ({ image_versions2: { candidates: [{ url: `https://cdn.example.org/${name}`, width, height: width }] } });

const cases = {
  tiktok: {
    url: "https://www.tiktok.com/@sample/video/1",
    reply: () => ({ code: 0, data: { id: "71", title: "Clip", hdplay: "https://cdn.example.org/hd.mp4", play: "https://cdn.example.org/sd.mp4", music: "/a.mp3" } }),
    options: ["video mp4 https://www.tikwm.com/video/media/hdplay/71.mp4", "video mp4 https://www.tikwm.com/video/media/play/71.mp4", "audio mp3 https://www.tikwm.com/a.mp3"],
  },
  twitch: {
    url: "https://clips.twitch.tv/SmokyFragileFoxRedCoat-MRH2eCK-8aE8xUzd",
    reply: ({ url }) => {
      assert.equal(url, "https://gql.twitch.tv/gql");
      return [{ data: { clip: {
        id: "3111360163", slug: "SmokyFragileFoxRedCoat-MRH2eCK-8aE8xUzd", title: "Clip", durationSeconds: 29,
        thumbnailURL: "https://cdn.example.org/thumb.jpg",
        videoQualities: [
          { frameRate: 30, quality: "360", sourceURL: "https://cdn.example.org/360.mp4" },
          { frameRate: 60, quality: "1080", sourceURL: "https://cdn.example.org/1080.mp4" },
        ],
        playbackAccessToken: { value: "tok", signature: "sig" },
      } } }];
    },
    options: [
      "video mp4 https://cdn.example.org/1080.mp4?sig=sig&token=tok",
      "video mp4 https://cdn.example.org/360.mp4?sig=sig&token=tok",
    ],
  },
  dailymotion: {
    url: "https://www.dailymotion.com/video/xc0in3m",
    reply: ({ url }) => {
      assert.equal(url, "https://www.dailymotion.com/player/metadata/video/xc0in3m");
      return { id: "xc0in3m", title: "Clip", duration: 120, owner: { screenname: "Owner" },
        thumbnails: { "720": "https://cdn.example.org/thumb.jpg" } };
    },
    options: ["photo jpg https://cdn.example.org/thumb.jpg"],
  },
  snackvideo: {
    url: "https://snackvideo.com/@sample/video/123",
    reply: () => '<script type="application/ld+json">' + JSON.stringify({
      "@type": "VideoObject", name: "Clip", contentUrl: "https://cdn.example.org/vine.mp4",
      thumbnailUrl: ["https://cdn.example.org/cover.webp"], duration: "PT4M42S", creator: "Owner",
    }) + "</script>",
    options: ["video mp4 https://cdn.example.org/vine.mp4"],
  },
  instagram: {
    url: "https://www.instagram.com/p/abc/?img_index=1",
    reply: () => page({ items: [{ code: "abc", caption: { text: "Clip\nSecond line" }, carousel_media: [
      image("1.jpg"), { ...image("cover.jpg"), video_versions: [{ url: "https://cdn.example.org/2.mp4", width: 720, height: 1280 }] },
    ] }] }),
    options: ["video mp4 https://cdn.example.org/2.mp4", "photo jpg https://cdn.example.org/1.jpg"],
  },
  youtube: {
    url: "https://youtu.be/abcdefghijk",
    reply: () => ({ title: "Clip", author_name: "Sam" }),
    options: ["video mp4 youtube_resolve:1080p:abcdefghijk", "video mp4 youtube_resolve:mp4:abcdefghijk",
      "video mp4 youtube_resolve:360p:abcdefghijk", "audio mp3 youtube_resolve:mp3:abcdefghijk"],
  },
  twitter: {
    url: "https://x.com/sample/status/1",
    reply: () => ({ tweet: { text: "Clip https://t.co/abc", media: { photos: [{ url: "https://cdn.example.org/1.jpg" }],
      videos: [{ url: "https://cdn.example.org/v.mp4", width: 1280, height: 720 }] } } }),
    options: ["video mp4 https://cdn.example.org/v.mp4", "photo jpg https://cdn.example.org/1.jpg"],
  },
  spotify: {
    url: "https://open.spotify.com/track/abcdefghij0123456789ab",
    reply: () => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: {
      entity: { name: "Clip", audioPreview: { url: "https://cdn.example.org/preview" } } } } } } })}</script>`,
    title: "Clip (Preview)",
    options: ["audio mp3 https://cdn.example.org/preview"],
  },
  applemusic: {
    url: "https://music.apple.com/id/album/sample/1?i=2",
    reply: ({ url }) => {
      assert.match(url, /lookup\?id=2&country=id$/);
      return { results: [{ trackName: "Clip", previewUrl: "https://cdn.example.org/preview.m4a" }] };
    },
    title: "Clip (Preview)",
    options: ["audio m4a https://cdn.example.org/preview.m4a"],
  },
  pinterest: {
    url: "https://www.pinterest.co.uk/pin/123/",
    // The background is part of Pinterest's own interface, not of the pin.
    reply: () => "<style>:root{--bg:url(https://i.pinimg.com/originals/aa/bb/cc/interface.png)}</style>" +
      [{ "@type": "SocialMediaPosting", headline: "Clip", image: "https://i.pinimg.com/originals/1.jpg" },
        { "@type": "VideoObject", contentUrl: "https://v1.pinimg.com/videos/mc/720p/2.mp4" }]
        .map(data => `<script type="application/ld+json">${JSON.stringify(data)}</script>`).join(""),
    options: ["video mp4 https://v1.pinimg.com/videos/mc/720p/2.mp4", "photo jpg https://i.pinimg.com/originals/1.jpg"],
  },
  facebook: {
    url: "https://m.facebook.com/reel/123456789",
    reply: () => '<meta property="og:title" content="2M views &#xb7; 1K reactions | Clip | Facebook">' +
      page({ id: "123456789", browser_native_hd_url: "https://cdn.example.org/hd.mp4", browser_native_sd_url: "https://cdn.example.org/sd.mp4" }),
    options: ["video mp4 https://cdn.example.org/hd.mp4", "video mp4 https://cdn.example.org/sd.mp4"],
  },
  threads: {
    url: "https://www.threads.com/@sample/post/abc",
    reply: () => page({ post: { code: "abc", caption: { text: "Clip" }, ...image("1.jpg") } }),
    options: ["photo jpg https://cdn.example.org/1.jpg"],
  },
  pixiv: {
    url: "https://www.pixiv.net/en/artworks/123",
    reply: ({ url }) => url.endsWith("/pages")
      ? { body: [{ urls: { original: "https://cdn.example.org/p0.png" } }, { urls: { original: "https://cdn.example.org/p1.jpg" } }] }
      : { body: { title: "Clip", pageCount: 2, urls: { original: "https://cdn.example.org/p0.png" } } },
    options: ["photo png https://cdn.example.org/p0.png", "photo jpg https://cdn.example.org/p1.jpg"],
  },
  bilibili: {
    url: "https://www.bilibili.com/video/av123",
    reply: ({ url }) => url.includes("/view?aid=123")
      ? { data: { title: "Clip", cid: 1 } } : { data: { durl: [{ url: "https://cdn.example.org/v.mp4" }] } },
    options: ["video mp4 https://cdn.example.org/v.mp4"],
  },
  reddit: {
    url: "https://www.reddit.com/r/sample/comments/abc/clip/",
    reply: ({ url }) => {
      assert.equal(url, "https://embed.reddit.com/r/sample/comments/abc/?embed=true");
      const source = (height, bitrateBps) => ({ source: { url: `https://cdn.example.org/${height}.mp4`, bitrateBps, dimensions: { width: height * 2, height } } });
      return `<h1>Clip</h1><shreddit-player packaged-media-json="${attribute({ playbackMp4s: { duration: 9, permutations: [source(360, 1), source(720, 2)] } })}">`;
    },
    options: ["video mp4 https://cdn.example.org/720.mp4", "video mp4 https://cdn.example.org/360.mp4"],
  },
  terabox: {
    url: "https://1024terabox.com/s/abc",
    reply: () => ({ title: "Clip", files: [{ filename: "Folder", isDir: true, downloadUrl: "https://cdn.example.org/0" },
      { filename: "movie.mp4", downloadUrl: "https://cdn.example.org/1" }, { filename: "notes.v2.zip", downloadUrl: "https://cdn.example.org/2" }] }),
    options: ["video mp4 https://cdn.example.org/1", "file zip https://cdn.example.org/2"],
  },
};

const describe = media => [...media.formats, ...media.photos].map(option => `${option.type} ${option.ext} ${option.url}`);

test("every supported platform has a sample here", () => {
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(PLATFORM_REGISTRY).sort());
});

for (const [platform, { url, reply, options, title = "Clip" }] of Object.entries(cases)) {
  test(`${platform} offers the files of a post`, async t => {
    t.mock.method(console, "warn", () => {});
    const media = await extractMedia(url, async request => reply(request));
    assert.equal(media.platform, platform);
    assert.equal(media.title, title);
    assert.deepEqual(describe(media), options);
  });

  // YouTube answers with its links before the file is requested.
  if (platform === "youtube") continue;
  test(`${platform} never turns a blocked page into a download`, async t => {
    t.mock.method(console, "warn", () => {});
    await assert.rejects(extractMedia(url, async () => "<!doctype html><title>Please sign in</title>"));
    await assert.rejects(extractMedia(url, async () => ({})));
  });
}

test("files of one post get different names, even when the title is long", async () => {
  const caption = { text: "x".repeat(200) };
  const media = await extractMedia(cases.threads.url, async () =>
    page({ code: "abc", caption, carousel_media: [image("1.jpg"), image("2.jpg"), image("3.jpg")] }));
  assert.equal(media.hasPdfOption, true);
  assert.equal(new Set(media.photos.map(photo => photo.title.slice(0, 80))).size, 3);
});

test("Pixiv photos carry the Referer that their host asks for", async () => {
  const media = await extractMedia(cases.pixiv.url, async request => cases.pixiv.reply(request));
  for (const photo of media.photos) assert.deepEqual(photo.headers, { Referer: "https://www.pixiv.net/" });
});

test("TikWM's own links are only used for TikTok, and one quality is offered once", async () => {
  const tikwm = data => async ({ url }) => {
    if (!url.startsWith("https://www.tikwm.com/api/")) throw new Error("HTTP 404");
    return { code: 0, data: { id: "71", title: "Clip", ...data } };
  };
  const links = async (url, data) => (await extractMedia(url, tikwm(data))).formats.map(option => option.url);
  const both = { hdplay: "https://cdn.example.org/hd.mp4", play: "https://cdn.example.org/sd.mp4" };
  assert.deepEqual(await links("https://vt.tiktok.com/abc/", { play: both.play, hdplay: both.play }), ["https://www.tikwm.com/video/media/hdplay/71.mp4"]);
});

test("photo posts on TikTok do not offer their soundtrack as a video", async () => {
  const data = { title: "Clip", images: ["https://cdn.example.org/1.jpg"], play: "https://cdn.example.org/a.mp3", music: "https://cdn.example.org/a.mp3" };
  assert.deepEqual(describe(await extractMedia(cases.tiktok.url, async () => ({ code: 0, data }))),
    ["audio mp3 https://cdn.example.org/a.mp3", "photo jpg https://cdn.example.org/1.jpg"]);
});

test("short Reddit links use the address they redirect to, or ask for the full one", async t => {
  t.mock.method(console, "warn", () => {});
  const open = target => async request => request.url.includes("embed.reddit.com")
    ? cases.reddit.reply(request) : { body: "", url: target };
  const media = await extractMedia("https://redd.it/abc", open("https://www.reddit.com/r/sample/comments/abc/clip/"));
  assert.equal(media.title, "Clip");
  await assert.rejects(extractMedia("https://redd.it/abc", open("https://www.reddit.com/")), /full address/);
});
