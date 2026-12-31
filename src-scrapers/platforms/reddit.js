// src-scrapers/platforms/reddit.js
// Reddit closed its JSON API to visitors. The official embed player still
// publishes the MP4 files, including sound, and the pictures of a gallery.
import { fetchPage, fetchPageWithUrl, finalError } from "../lib/http.js";
import { attribute, decodeEntities, textOf } from "../lib/html.js";
import { withRetry } from "../lib/retry.js";

const POST_PATH = /\/((?:r|u|user)\/[^/?#]+)\/comments\/([a-z0-9]+)/i;

async function postPath(url, fetchClient) {
  let match = url.match(POST_PATH);
  if (!match) {
    // Share links (/s/...), redd.it and /gallery/ redirect to the full address.
    const page = await fetchPageWithUrl(fetchClient, url, "Reddit");
    match = page.url.match(POST_PATH);
  }
  if (!match) throw finalError("Open this Reddit link in a browser, then copy the full address with /comments/ in it.");
  return `${match[1].replace(/^u\//i, "user/")}/comments/${match[2]}`;
}

/** preview.redd.it/<title>-v0-<name>.png is a resized copy of i.redd.it/<name>.png. */
function originalImage(link) {
  const url = new URL(link);
  const name = url.pathname.match(/([a-z0-9]+\.(?:png|jpe?g|gif|webp))$/i)?.[1];
  return url.hostname === "preview.redd.it" && name ? `https://i.redd.it/${name}` : url.href;
}

export async function scrapeReddit(url, fetchClient) {
  return withRetry(async () => {
    const path = await postPath(url, fetchClient);
    const html = await fetchPage(fetchClient, `https://embed.reddit.com/${path}/?embed=true`, "Reddit");
    const title = textOf(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]);
    if (!title) throw finalError("Reddit does not show this post. It may be private, deleted or from a restricted community.");

    const player = /<shreddit-player[^>]*>/i;
    const packaged = attribute(html, player, "packaged-media-json");
    const files = (packaged ? JSON.parse(packaged).playbackMp4s?.permutations || [] : [])
      .map(item => item.source)
      .filter(source => /^https?:\/\//i.test(source?.url))
      .sort((a, b) => (b.bitrateBps || 0) - (a.bitrateBps || 0));

    // Only the post's own media sit in the gallery or the media link.
    const gallery = html.match(/<gallery-carousel[\s\S]*?<\/gallery-carousel>/i)?.[0] || "";
    const pictures = [...gallery.matchAll(/<img[^>]*>/gi)].map(match => attribute(match[0], /<img[^>]*>/i, "src"));
    if (!files.length && !pictures.length) {
      const single = html.match(/https:\/\/(?:i|preview)\.redd\.it\/[^"'\s)]+\.(?:png|jpe?g|gif|webp)[^"'\s)]*/i)?.[0];
      if (single) pictures.push(decodeEntities(single));
    }
    const images = [...new Set(pictures.filter(link => /^https:\/\/(?:i|preview)\.redd\.it\//i.test(link)).map(originalImage))];
    if (!files.length && !images.length) throw finalError("This Reddit post has no photo or video hosted by Reddit.");

    const author = html.match(/reddit\.com\/user\/([\w-]+)/)?.[1];
    return {
      platform: "reddit",
      title,
      author: `${author ? `u/${author} in ` : ""}${path.split("/comments/")[0].replace(/^user\//, "u/")}`,
      thumbnail: attribute(html, player, "poster") || images[0] || "",
      duration: Math.round(packaged ? JSON.parse(packaged).playbackMp4s?.duration || 0 : 0),
      formats: files.map((file, i) => {
        const { width = 0, height = 0 } = file.dimensions || {};
        const quality = height ? `${height}p` : i === 0 ? "Best" : "Lower quality";
        return { id: `reddit_video_${i + 1}`, label: `Reddit Video (${width && height ? `${width}x${height}` : quality})`, quality, type: "video", ext: "mp4", url: file.url };
      }),
      photos: images.map((image, i) => ({
        id: `reddit_p${i + 1}`,
        label: images.length > 1 ? `Photo ${i + 1}` : "Full Resolution Image",
        url: image,
        ext: image.match(/\.(png|jpe?g|gif|webp)(?:\?|$)/i)?.[1].toLowerCase() || "jpg",
        type: "photo",
      })),
    };
  }, { label: "Reddit" });
}
