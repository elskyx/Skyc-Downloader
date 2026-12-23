// src-scrapers/platforms/pixiv.js
import { fetchJson, finalError } from "../lib/http.js";
import { withRetry } from "../lib/retry.js";

// The image host only answers requests that come from pixiv.net.
const REFERER = { Referer: "https://www.pixiv.net/" };
const UGOIRA = 2;

export async function scrapePixiv(url, fetchClient) {
  const id = url.match(/(?:artworks\/|illust_id=|\/i\/)(\d+)/i)?.[1];
  if (!id) throw new Error("Use the link of a Pixiv artwork.");
  const api = `https://www.pixiv.net/ajax/illust/${id}`;

  return withRetry(async () => {
    const art = (await fetchJson(fetchClient, api, "Pixiv", REFERER))?.body;
    if (!art?.title && !art?.urls) throw new Error("Pixiv did not return this artwork.");

    let pages = [{ urls: art.urls }];
    if (art.pageCount > 1) pages = (await fetchJson(fetchClient, `${api}/pages`, "Pixiv", REFERER))?.body || [];
    const links = pages.map(page => page?.urls?.original || page?.urls?.regular).filter(Boolean);
    if (!links.length) throw finalError("Pixiv shows this artwork only to signed-in users.");

    return {
      platform: "pixiv",
      title: art.title || "Pixiv Artwork",
      author: art.userName || "Pixiv Artist",
      // The regular thumbnails need the same Referer, which an <img> cannot send.
      thumbnail: `https://embed.pixiv.net/artwork.php?illust_id=${id}`,
      duration: 0,
      formats: [],
      photos: links.map((link, i) => ({
        id: `pixiv_p${i + 1}`,
        label: art.illustType === UGOIRA ? "First frame of the animation" : links.length > 1 ? `Page ${i + 1} (Original)` : "Original Full Resolution",
        url: link,
        ext: link.match(/\.([a-z]{3,4})$/i)?.[1].toLowerCase() || "jpg",
        type: "photo",
        headers: REFERER,
      })),
    };
  }, { label: "Pixiv" });
}
