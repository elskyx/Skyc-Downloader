// The app's download code with stand-ins for the Windows, Android and browser side.
import test from "node:test";
import assert from "node:assert/strict";
import { downloadAndSaveMediaStream, fetchImageBytes } from "../public/js/downloader/storage.js";
import { downloadTarget, sanitizeFilename } from "../public/js/downloader/filename.js";
import { isRetryableError } from "../public/js/utils/retry.js";

const data = { title: "Clip", platform: "pixiv" };
const photo = { url: "https://cdn.example.org/1.jpg", type: "photo", ext: "jpg", headers: { Referer: "https://www.pixiv.net/" } };
const request = { ...downloadTarget(data, photo), url: photo.url };
const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13);

function withWindow(t, value) {
  globalThis.window = value;
  t.after(() => delete globalThis.window);
}

/** Lets the pause before another try pass at once. */
function skipPauses(t) {
  t.mock.method(globalThis, "setTimeout", run => queueMicrotask(run));
  t.mock.method(console, "warn", () => {});
}

test("Windows receives the headers and type, and its file name is kept", async t => {
  const calls = [];
  withWindow(t, { __TAURI__: { core: { invoke: async (command, args) => {
    calls.push([command, args]);
    return command === "fetch_image_bytes" ? png.buffer : { path: "C:\\Pictures\\Clip.png", filename: "Clip.png", file_size: 12 };
  } } } });
  const saved = await downloadAndSaveMediaStream(request);
  assert.deepEqual(saved, { success: true, path: "C:\\Pictures\\Clip.png", filename: "Clip.png", fileSize: 12 });
  assert.deepEqual(calls[0], ["download_media_stream",
    { url: photo.url, filename: "Clip.jpg", subfolder: "Pictures/Skyc", kind: "photo", headers: photo.headers }]);
  assert.deepEqual(await fetchImageBytes(photo), png);
  assert.deepEqual(calls[1], ["fetch_image_bytes", { url: photo.url, headers: photo.headers }]);
});

test("Windows errors reach the user as text", async t => {
  withWindow(t, { __TAURI__: { core: { invoke: async () => { throw "Download failed with HTTP 403 Forbidden"; } } } });
  await assert.rejects(downloadAndSaveMediaStream(request), /HTTP 403/);
  await assert.rejects(fetchImageBytes(photo), /HTTP 403/);
});

test("only temporary failures are worth another try", () => {
  const temporary = [
    "Bandcamp answered HTTP 429", "HTTP 503", "Your request rate is above 1 request/second",
    "error sending request for url (https://cdn.example.org/1.mp4)", "Stream read failed: error decoding response body",
    "Failed to connect to cdn.example.org/192.0.2.1:443", "timeout", "timed out", "unexpected end of stream",
    "fetch failed", "Failed to fetch", "terminated", "Empty or incomplete download",
  ];
  const lasting = [
    "HTTP 403", "Download failed with HTTP 404", "Invalid filename", "This post is private.",
    "The server returned a web page instead of a video.", "",
  ];
  assert.deepEqual(temporary.filter(message => !isRetryableError(new Error(message))), []);
  assert.deepEqual(lasting.filter(message => isRetryableError(new Error(message))), []);
});

test("a lost connection is tried again, a refused file is not", async t => {
  skipPauses(t);
  const answers = ["error sending request for url (https://cdn.example.org/1.jpg)", "Download failed with HTTP 404 Not Found"];
  withWindow(t, { __TAURI__: { core: { invoke: async () => { throw answers.shift(); } } } });
  await assert.rejects(downloadAndSaveMediaStream(request), /HTTP 404/);
  assert.equal(answers.length, 0);
});

test("Android receives the headers and type, and refused files are errors", async t => {
  const calls = [];
  let answer = { success: true, path: "/storage/emulated/0/Pictures/Skyc/Clip.png", filename: "Clip.png", fileSize: 12 };
  withWindow(t, { SkycNativeHttp: {
    downloadFileNative: json => { calls.push(JSON.parse(json)); return JSON.stringify(answer); },
    fetchImageBytes: json => { calls.push(JSON.parse(json)); return JSON.stringify({ success: true, data: Buffer.from(png).toString("base64") }); },
  } });
  assert.equal((await downloadAndSaveMediaStream(request)).filename, "Clip.png");
  assert.equal(calls[0].kind, "photo");
  assert.deepEqual(calls[0].headers, photo.headers);
  assert.deepEqual(await fetchImageBytes(photo), png);
  assert.deepEqual(calls[1], { url: photo.url, headers: photo.headers });
  answer = { success: false, error: "The server returned HTML instead of media." };
  await assert.rejects(downloadAndSaveMediaStream(request), /HTML instead of media/);
});

test("Android prefers async JSBridge methods without blocking the caller", async t => {
  const calls = [];
  withWindow(t, {
    SkycNativeHttp: {
      downloadFileNativeAsync: (id, json) => {
        calls.push(["download", JSON.parse(json)]);
        setTimeout(() => {
          globalThis.window.__skycNativeResolve(
            id,
            JSON.stringify({ success: true, path: "/storage/emulated/0/Pictures/Skyc/Async.png", filename: "Async.png", fileSize: 12 }),
          );
        }, 5);
      },
      fetchImageBytesAsync: (id, json) => {
        calls.push(["image", JSON.parse(json)]);
        setTimeout(() => {
          globalThis.window.__skycNativeResolve(
            id,
            JSON.stringify({ success: true, data: Buffer.from(png).toString("base64") }),
          );
        }, 5);
      },
    },
  });
  assert.equal((await downloadAndSaveMediaStream(request)).filename, "Async.png");
  assert.deepEqual(await fetchImageBytes(photo), png);
  assert.equal(calls[0][0], "download");
  assert.equal(calls[1][0], "image");
});

test("the browser saves real media under its real type and nothing else", async t => {
  const saved = [];
  withWindow(t, {});
  globalThis.document = { body: { appendChild() {}, removeChild() {} }, createElement: () => ({ click() { saved.push(this.download); } }) };
  t.after(() => delete globalThis.document);
  skipPauses(t);
  let answer = () => new Response(png, { headers: { "Content-Type": "image/jpeg" } });
  const fetched = t.mock.method(globalThis, "fetch", async () => answer());

  const result = await downloadAndSaveMediaStream(request);
  assert.equal(result.filename, "Clip.png");
  assert.equal(result.isExternalDispatch, true);
  for (const [tries, refused] of [
    [1, () => new Response("<html>Sign in</html>", { headers: { "Content-Type": "image/jpeg" } })],
    [1, () => new Response(null, { status: 403 })],
    [3, () => new Response(png, { headers: { "Content-Length": "999" } })],
  ]) {
    answer = refused;
    const before = fetched.mock.callCount();
    await assert.rejects(downloadAndSaveMediaStream(request));
    assert.equal(fetched.mock.callCount() - before, tries);
  }
  assert.deepEqual(saved, ["Clip.png"]);
});

test("a download goes to the folder of its type under a valid name", () => {
  const target = option => downloadTarget({ title: "Post" }, option);
  assert.equal(target({ type: "audio" }).filename, "Post.mp3");
  assert.equal(target({ type: "video", ext: "mp4", title: "Post (video 2)" }).filename, "Post (video 2).mp4");
  assert.equal(target({ type: "file", ext: "zip" }).subfolder, "Download/Skyc");
  assert.deepEqual(target({}).headers, {});
  // A cut in the middle of an emoji leaves half a character, which native code refuses.
  assert.equal(sanitizeFilename("x".repeat(79) + "😀"), "x".repeat(79));
  assert.equal(sanitizeFilename("CON"), "_CON");
  assert.equal(sanitizeFilename("nul.txt"), "_nul.txt");
  assert.equal(sanitizeFilename("clip. ."), "clip");
  assert.match(sanitizeFilename(".."), /^skyc_\d+$/);
});
