import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detectPlatform, downloadMediaFile, scrapeUrl, compileImagesToPdf, sanitizeFilename } from "../cli/engine.js";

test("each platform URL reaches its own handler", async t => {
  const domains = {
    tiktok: "www.tiktok.com", instagram: "instagram.com",
    youtube: "youtu.be", twitter: "x.com", spotify: "open.spotify.com",
    applemusic: "music.apple.com", pinterest: "pin.it", facebook: "fb.watch",
    threads: "threads.net", pixiv: "pixiv.net",
    bilibili: "b23.tv", reddit: "redd.it", terabox: "www.terabox.com",
    twitch: "clips.twitch.tv", dailymotion: "www.dailymotion.com", snackvideo: "snackvideo.com"
  };
  const registry = globalThis.__SkycScraperEngine.PLATFORM_REGISTRY;
  assert.deepEqual(Object.keys(registry).sort(), Object.keys(domains).sort());
  for (const [name, domain] of Object.entries(domains)) {
    t.mock.method(registry, name, async () => ({ platform: name, formats: [{ url: `https://example.org/${name}.mp4` }] }));
    const url = `https://${domain}/example?ref=youtube.com`;
    assert.equal(detectPlatform(url), name);
    assert.equal((await scrapeUrl(url)).platform, name);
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
  await assert.rejects(downloadMediaFile("ok", path.join(target, "inside-a-file")));
  const pdf = path.join(dir, "album.pdf");
  await assert.rejects(compileImagesToPdf(["image.jpg", "bad"], pdf), /Image 2 of 2/);
  assert.equal(fs.existsSync(pdf), false);
});

test("a taken name gets a number and the first file stays", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skyc-names-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const png = fs.readFileSync(new URL("../public/favicon.png", import.meta.url));
  t.mock.method(globalThis, "fetch", async () => new Response(png, { headers: { "Content-Type": "image/png" } }));
  fs.writeFileSync(path.join(dir, "Vol. 2 final.png"), "original");

  // Downloads that run together must not pick the same name either.
  const target = path.join(dir, "Vol. 2 final.png");
  const saved = await Promise.all([downloadMediaFile("a", target), downloadMediaFile("b", target)]);
  assert.deepEqual(saved.map(file => path.basename(file.path)).sort(), ["Vol. 2 final (2).png", "Vol. 2 final (3).png"]);

  const pdf = path.join(dir, "album.pdf");
  assert.equal((await compileImagesToPdf(["image"], pdf)).path, pdf);
  assert.equal((await compileImagesToPdf(["image"], pdf)).path, path.join(dir, "album (2).pdf"));

  assert.equal(fs.readFileSync(path.join(dir, "Vol. 2 final.png"), "utf8"), "original");
  for (const file of saved) assert.deepEqual(fs.readFileSync(file.path), png);
  assert.equal(fs.readdirSync(dir).length, 5);
});

test("incomplete streams preserve the original file and leave no partial file", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skyc-drop-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, "movie");
  fs.writeFileSync(target, "original");
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "setTimeout", run => queueMicrotask(run));
  const fetched = t.mock.method(globalThis, "fetch", async () => new Response("abc", { headers: { "Content-Length": "12" } }));
  await assert.rejects(downloadMediaFile("mock", target), /incomplete/);
  assert.equal(fetched.mock.callCount(), 3);
  assert.equal(fs.readFileSync(target, "utf8"), "original");
  assert.deepEqual(fs.readdirSync(dir), ["movie"]);
});

test("successful HTTP responses containing error documents never replace media", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skyc-errors-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const target = path.join(dir, "movie.mp4");
  fs.writeFileSync(target, "original");
  const responses = [
    [new Response("Sign in", { headers: { "Content-Type": "Text/HTML; charset=utf-8" } }), /HTML/],
    [new Response("Denied", { headers: { "Content-Type": "application/problem+json" } }), /JSON/],
    [new Response("Empty", { headers: { "Content-Type": "text/xml" } }), /XML/],
    [new Response("<html>" + " ".repeat(4096)), /HTML/],
    [new Response(null, { status: 204 }), /incomplete/],
    [new Response("partial", { status: 206 }), /incomplete/],
    [new Response("partial", { headers: { "Content-Range": "bytes 0-6/14" } }), /incomplete/],
    [new Response("Forbidden", { status: 403 }), /403/],
  ];
  for (const [text, expected] of [
    ["\uFEFF    <!DoCtYpE html><title>Sign in</title>", /HTML/],
    ["\n<html><body>Challenge</body></html>", /HTML/],
    ['  {"error":"media unavailable"}', /JSON/],
    ['[{"code":404}]', /JSON/],
    ["[null, false]", /JSON/],
    ["<?xml version='1.0'?><Error/>", /XML/],
    ["<Error><Code>AccessDenied</Code></Error>", /XML/],
  ]) {
    const body = new ReadableStream({
      start(controller) {
        for (const byte of Buffer.from(text)) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    responses.push([new Response(body, { headers: { "Content-Type": "video/mp4" } }), expected]);
  }
  let current;
  t.mock.method(globalThis, "fetch", async () => current);
  for (const [response, message] of responses) {
    current = response;
    await assert.rejects(downloadMediaFile("mock", target), message);
    assert.equal(fs.readFileSync(target, "utf8"), "original");
    assert.deepEqual(fs.readdirSync(dir), ["movie.mp4"]);
  }
});

test("valid binary streams keep all bytes and PDF failures preserve prior output", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skyc-valid-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const png = fs.readFileSync(new URL("../public/favicon.png", import.meta.url));
  t.mock.method(globalThis, "fetch", async url => url === "bad"
    ? Response.json({ error: "missing" }) : new Response(png, { headers: { "Content-Type": "application/octet-stream" } }));
  const target = path.join(dir, "cover.png");
  const saved = await downloadMediaFile("image", target);
  assert.equal(saved.size, png.length);
  assert.deepEqual(fs.readFileSync(target), png);
  const pdf = path.join(dir, "album.pdf");
  await compileImagesToPdf(["image"], pdf);
  const original = fs.readFileSync(pdf);
  assert.equal(original.toString("ascii", 0, 5), "%PDF-");
  await assert.rejects(compileImagesToPdf(["image", "bad"], pdf), /Image 2 of 2/);
  assert.deepEqual(fs.readFileSync(pdf), original);
  assert.deepEqual(fs.readdirSync(dir).sort(), ["album.pdf", "cover.png"]);
});

test("CLI sanitizes Windows-reserved filenames and rejects unsupported PDF image formats", async t => {
  assert.equal(sanitizeFilename("CON"), "_CON");
  assert.equal(sanitizeFilename("nul.txt"), "_nul.txt");
  assert.equal(sanitizeFilename("clip. ."), "clip");
  assert.match(sanitizeFilename(".."), /^skyc_\d+$/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skyc-pdf-fmt-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const webp = Buffer.from("52494646240000005745425056503820", "hex");
  t.mock.method(globalThis, "fetch", async url =>
    url === "webp" ? new Response(webp, { headers: { "Content-Type": "image/webp" } }) : new Response("<html>err</html>", { headers: { "Content-Type": "text/html" } }));
  const pdf = path.join(dir, "album.pdf");
  await assert.rejects(compileImagesToPdf(["webp"], pdf), /Unsupported image format \(webp\)/);
  await assert.rejects(compileImagesToPdf(["html"], pdf), /HTML instead of media/);
  assert.equal(fs.existsSync(pdf), false);
});
