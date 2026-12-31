// src-scrapers/platforms/instagram.js
// The public post page carries the media as JSON. FastDL covers posts that
// Instagram hides from visitors on some networks.
import { fetchPage, fetchPageWithUrl, finalError } from "../lib/http.js";
import { attribute, metaContent, textOf } from "../lib/html.js";
import { describePost, findPost } from "../lib/metaPost.js";
import { firstSuccess } from "../lib/retry.js";
import { searchTokenHost } from "../lib/tokenHost.js";

const POST_PATH = /instagram\.com\/(?:[^/?#]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;

async function resolvePost(url, fetchClient) {
  let match = url.match(POST_PATH);
  // "Share" links hide the real shortcode behind a redirect.
  if (/instagram\.com\/share\//i.test(url)) {
    const page = await fetchPageWithUrl(fetchClient, url, "Instagram Share");
    match = page.url.match(POST_PATH) || metaContent(page.html, "og:url").match(POST_PATH);
  }
  if (!match) throw finalError("Use the link of an Instagram post or reel.");
  const kind = match[1].toLowerCase().replace("reels", "reel");
  return { code: match[2], page: `https://www.instagram.com/${kind}/${match[2]}/` };
}

async function viaPublicPage(post, fetchClient) {
  const html = await fetchPage(fetchClient, post.page, "Instagram");
  const data = findPost(html, post.code);
  const media = data && describePost(data, "instagram", "Instagram Post");
  if (!media) throw new Error("Instagram did not show this post to visitors.");
  return media;
}

async function viaFastDl(post, fetchClient) {
  return searchTokenHost(fetchClient, post.page);
}

async function viaEmbed(post, fetchClient) {
  const html = await fetchPage(fetchClient, `https://www.instagram.com/p/${post.code}/embed/captioned/`, "Instagram Embed");
  const image = attribute(html, /<img[^>]+class="EmbeddedMediaImage"[^>]*>/i, "src");
  // For videos and albums the embed holds only a cover, which is not the post.
  if (!/data-media-type="GraphImage"/.test(html) || !image) throw new Error("The embed does not contain the full post.");
  const authorText = textOf(html.match(/<a[^>]+class="UsernameText[^>]*>([\s\S]*?)<\/a>/i)?.[1]);
  const authorHref = attribute(html, /<a[^>]+class="UsernameText[^>]*>/i, "href");
  let handle = authorText;
  if (!handle && authorHref) {
    try {
      handle = new URL(authorHref, "https://www.instagram.com").pathname.replace(/^\/+|\/+$/g, "");
    } catch (_) {}
  }
  return {
    platform: "instagram",
    title: "Instagram Photo",
    author: handle ? (handle.startsWith("@") ? handle : `@${handle}`) : "Instagram",
    thumbnail: image,
    duration: 0,
    formats: [],
    photos: [{ id: "instagram_photo_1", label: "Photo 1", url: image, ext: "jpg", type: "photo" }],
  };
}

export async function scrapeInstagram(url, fetchClient) {
  const post = await resolvePost(url, fetchClient);
  return firstSuccess([
    ["instagram", () => viaPublicPage(post, fetchClient)],
    ["fastdl", () => viaFastDl(post, fetchClient)],
    ["embed", () => viaEmbed(post, fetchClient)],
  ], "Instagram");
}
