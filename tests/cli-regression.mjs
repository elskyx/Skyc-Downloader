import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detectPlatform, downloadMediaFile, scrapeUrl, compileImagesToPdf } from "../cli/engine.js";

test("each platform URL reaches its own handler", async t => {
  const domains = {
    tiktok: "www.tiktok.com", douyin: "douyin.com", instagram: "instagram.com",
    youtube: "youtu.be", twitter: "x.com", spotify: "open.spotify.com",
    applemusic: "music.apple.com", pinterest: "pin.it", facebook: "fb.watch",
    threads: "threads.net", bandcamp: "example.bandcamp.com", pixiv: "pixiv.net",
    bilibili: "b23.tv", rednote: "xhslink.com", reddit: "redd.it", terabox: "www.terabox.com"
  };
  const registry = globalThis.__SkycScraperEngine.PLATFORM_REGISTRY;
  assert.deepEqual(Object.keys(registry).sort(), Object.keys(domains).sort());
  for (const [name, domain] of Object.entries(domains)) {
    t.mock.method(registry, name, async () => name);
    const url = `https://${domain}/example?ref=youtube.com`;
    assert.equal(detectPlatform(url), name);
    assert.equal(await scrapeUrl(url), name);
  }
  assert.equal(detectPlatform("https://notx.com/twitter.com"), "generic");
});

test("CLI extracts Twitter video metadata", async t => {
  const url = "https://example.org/movie.mp4";
  t.mock.method(globalThis, "fetch", async () => Response.json({
    tweet: { text: "Example", media: { videos: [{ url }] } }
  }));
  const media = await scrapeUrl("https://x.com/test/status/123");
  assert.equal(media.formats[0].url, url);
});

test("CLI waits for file writes and rejects failed downloads and partial PDFs", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skyc-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, "media");
  const bytes = fs.readFileSync(new URL("../public/favicon.png", import.meta.url));
  t.mock.method(globalThis, "fetch", async url => url === "bad" ? new Response(null, { status: 404 }) : new Response(bytes));
  await downloadMediaFile("ok", target);
  assert.deepEqual(fs.readFileSync(target), bytes);
  await assert.rejects(downloadMediaFile("ok", dir));
  const pdf = path.join(dir, "album.pdf");
  await assert.rejects(compileImagesToPdf(["image.jpg", "bad"], pdf), /Image 2 of 2/);
  assert.equal(fs.existsSync(pdf), false);
});

test("incomplete streams preserve the original file and leave no partial file", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skyc-drop-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, "movie");
  fs.writeFileSync(target, "original");
  t.mock.method(globalThis, "fetch", async () => new Response("abc", { headers: { "Content-Length": "12" } }));
  await assert.rejects(downloadMediaFile("mock", target), /incomplete/);
  assert.equal(fs.readFileSync(target, "utf8"), "original");
  assert.deepEqual(fs.readdirSync(dir), ["movie"]);
});
