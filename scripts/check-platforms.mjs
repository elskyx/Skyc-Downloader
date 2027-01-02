// Checks the real platforms and measures how many work today.
//
//   npm run check:platforms                      all samples, first bytes of every option
//   npm run check:platforms -- tiktok reddit     only these platforms
//   npm run check:platforms -- https://...       your own public link
//   ... --app                                    with the HTTP client of the app
//   ... --full                                   save the first option and open it with ffprobe
//   ... --json report.json                       also write the results to a file
//
// PART means that the first and best option works but another one does not.
// It needs a normal home connection: platforms refuse many datacenter addresses,
// so this does not run in GitHub Actions. TeraBox has no lasting
// public sample. Pass a link of your own to check them.
//
// Once a day is enough. An internet provider can take many runs in a row for an
// attack and block a platform for a while; ERR_TLS_CERT_ALTNAME_INVALID is the sign.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs, promisify } from "node:util";
import { CHROME_UA, cliFetch, detectPlatform, downloadMediaFile, resolveStreamUrl } from "../cli/engine.js";
import { scraperFetch } from "../public/js/scrapers/httpHelper.js";

const SAMPLES = [
  "https://www.tiktok.com/@scout2015/video/6718335390845095173",
  "https://www.instagram.com/reel/CDUMkliABpa/",
  "https://www.instagram.com/p/BQ0eAlwhDrw/",
  "https://www.youtube.com/watch?v=jNQXAC9IVRw",
  "https://x.com/elonmusk/status/1585341984679469056",
  "https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl",
  "https://music.apple.com/us/album/better-together/1440857781?i=1440857786",
  "https://www.pinterest.com/pin/664281013778109217/",
  "https://www.facebook.com/facebook/videos/10153231379946729/",
  "https://www.facebook.com/reel/1195289147628387",
  "https://www.threads.com/@threads/post/DhGO_xADtWU",
  "https://clips.twitch.tv/SmokyFragileFoxRedCoat-MRH2eCK-8aE8xUzd",
  "https://www.dailymotion.com/video/xc0in3m",
  "https://snackvideo.com/@marimatos561/video/5217288797796877577",
  "https://www.pixiv.net/en/artworks/966412",
  "https://www.bilibili.com/video/BV17x411w7KC",
  "https://www.reddit.com/r/videos/comments/6rrwyj/that_small_heart_attack/",
  "https://www.reddit.com/r/pics/comments/hrrh23/",
];
const TIME_LIMIT = 60_000;
const PARALLEL = 5;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { app: { type: "boolean" }, full: { type: "boolean" }, json: { type: "string" } },
});
const links = positionals.filter(arg => /^https?:/i.test(arg));
const names = positionals.filter(arg => !links.includes(arg)).map(name => (name === "x" ? "twitter" : name));
const targets = links.length || names.length
  ? [...links, ...SAMPLES.filter(url => names.includes(detectPlatform(url)))] : SAMPLES;

const { extractMedia, checkMediaFile, MEDIA_PREFIX_BYTES } = globalThis.__SkycScraperEngine;
const ffprobe = promisify(execFile);
const reason = err => {
  const code = err.cause?.code;
  return code && !err.message.includes(code) ? `${err.message} (${code})` : err.message;
};
const withLimit = promise => {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(reject, TIME_LIMIT, new Error("no answer within a minute")); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
};

/** Reads only the start of a file and names its real type. */
async function peek(option) {
  const stop = new AbortController();
  try {
    const headers = { "User-Agent": CHROME_UA, ...option.headers };
    const res = await fetch(await resolveStreamUrl(option.url), { headers, signal: stop.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let bytes = Buffer.alloc(0);
    for await (const chunk of res.body) {
      bytes = Buffer.concat([bytes, chunk]);
      if (bytes.length >= MEDIA_PREFIX_BYTES) break;
    }
    return checkMediaFile(bytes, { kind: option.type, ext: option.ext, mime: res.headers.get("content-type") || "" });
  } finally {
    stop.abort();
  }
}

/** Saves the whole file the way the CLI does and lets ffprobe open it. */
async function saveAndOpen(option) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skyc-check-"));
  try {
    const saved = await downloadMediaFile(option.url, path.join(dir, `file.${option.ext}`), undefined, { headers: option.headers, kind: option.type });
    const { stdout } = await ffprobe("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height", "-of", "csv=p=0", saved.path]);
    return `${path.extname(saved.path).slice(1)} ${(saved.size / 1048576).toFixed(1)} MB ${stdout.trim().split(/\r?\n/).join(" + ")}`;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function check(url) {
  const started = Date.now();
  const result = { platform: detectPlatform(url), url, status: "FAIL", seconds: 0, options: [], error: "" };
  try {
    const media = await withLimit(extractMedia(url, flags.app ? scraperFetch : cliFetch));
    const options = [...media.formats, ...media.photos].slice(0, flags.full ? 1 : 6);
    result.options = await Promise.all(options.map(async option => {
      const entry = { label: option.label, ok: true, detail: "" };
      try {
        entry.detail = await withLimit(flags.full ? saveAndOpen(option) : peek(option));
      } catch (err) {
        entry.ok = false;
        entry.detail = reason(err);
      }
      return entry;
    }));
    if (result.options[0].ok) result.status = result.options.every(option => option.ok) ? "OK" : "PART";
  } catch (err) {
    result.error = reason(err);
  }
  result.seconds = Math.round((Date.now() - started) / 100) / 10;
  return result;
}

console.warn = () => {};
const results = [];
const queue = targets.entries();
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (const [i, url] of queue) results[i] = await check(url);
}));
for (const { platform, url, status, seconds, options, error } of results) {
  console.log(`${status.padEnd(4)} ${platform.padEnd(11)} ${String(seconds).padStart(5)}s  ${url}`);
  if (error) console.log(`       ${error}`);
  for (const option of options) if (flags.full || !option.ok) console.log(`       ${option.ok ? "" : "FAIL "}${option.label}: ${option.detail}`);
}
const platforms = [...new Set(results.map(result => result.platform))];
const working = platforms.filter(name => results.every(result => result.platform !== name || result.status !== "FAIL"));
console.log(`\n${working.length} of ${platforms.length} platforms work with the ${flags.app ? "app" : "CLI"} client.`);
if (flags.json) fs.writeFileSync(flags.json, JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2));
process.exit(working.length === platforms.length ? 0 : 1);
