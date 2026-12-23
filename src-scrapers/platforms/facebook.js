// src-scrapers/platforms/facebook.js
import { fetchPage, finalError } from "../lib/http.js";
import { attribute, findInPageData, metaContent } from "../lib/html.js";
import { firstSuccess } from "../lib/retry.js";

const idOf = url => url.match(/(?:\/videos\/(?:[^/?#]+\/)*?|\/reel\/|[?&](?:v|video_id)=)(\d{6,})/)?.[1] || "";
const isWeb = url => /^https?:\/\//i.test(url || "");

function describe(hd, sd, page) {
  const formats = [];
  if (isWeb(hd)) formats.push({ id: "fb_hd", label: "Facebook Video (HD)", quality: "HD", type: "video", ext: "mp4", url: hd });
  if (isWeb(sd) && sd !== hd) formats.push({ id: "fb_sd", label: "Facebook Video (SD)", quality: "SD", type: "video", ext: "mp4", url: sd });
  if (!formats.length) return null;

  // og:title reads "2M views · 1K reactions | caption | page name".
  const headline = metaContent(page, "og:title").split(" | ").filter(part => part !== "Facebook");
  const caption = metaContent(page, "og:description").split("\n")[0].trim();
  return {
    platform: "facebook",
    title: (caption || headline.at(-1) || "Facebook Video").slice(0, 90),
    author: headline.length > 2 ? headline.at(-1) : "Facebook",
    thumbnail: metaContent(page, "og:image"),
    duration: 0,
    formats,
    photos: [],
  };
}

export async function scrapeFacebook(url, fetchClient) {
  const address = url.replace(/^(https?:\/\/)(?:m|mbasic|web|touch)\.facebook\.com/i, "$1www.facebook.com");
  let html = "";
  let id = idOf(address);

  async function viaPage() {
    html = await fetchPage(fetchClient, address, "Facebook");
    // Share links and fb.watch only reveal the video id on the page itself.
    id ||= idOf(metaContent(html, "og:url")) || idOf(attribute(html, /<link[^>]+rel="canonical"[^>]*>/i, "href"));
    if (!id) throw finalError("This Facebook link does not lead to a public video.");
    // The page also lists related videos, so match the exact id.
    const video = findInPageData(html, id, node => node.id === id &&
      ("browser_native_hd_url" in node || "browser_native_sd_url" in node));
    const media = describe(video?.browser_native_hd_url, video?.browser_native_sd_url, html);
    if (!media) throw new Error("the page contains no video file");
    return media;
  }

  async function viaEmbedPlayer() {
    const target = id ? `https://www.facebook.com/reel/${id}` : address;
    const player = await fetchPage(fetchClient,
      `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(target)}`, "Facebook Player");
    const source = key => {
      const value = player.match(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`))?.[1];
      return value ? JSON.parse(value) : "";
    };
    const media = describe(source("hd_src"), source("sd_src"), html);
    if (!media) throw new Error("the video is private, deleted or cannot be embedded");
    return media;
  }

  return firstSuccess([["page", viaPage], ["player", viaEmbedPlayer]], "Facebook");
}
