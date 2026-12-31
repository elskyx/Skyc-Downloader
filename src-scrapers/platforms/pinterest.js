// src-scrapers/platforms/pinterest.js
import { CLIENT_UA } from "../lib/http.js";
import { decodeEntities } from "../lib/html.js";

// Pins also list HLS and DASH playlists, which are not files a player can open.
const isVideoFile = url => /^https?:\/\/[^?#]+\.mp4(?:[?#]|$)/i.test(url || "");

function extractPinId(url, html = "") {
  if (url) {
    const directMatch = url.match(/pin\/(\d+)/i);
    if (directMatch) return directMatch[1];
  }
  if (html) {
    const canonicalMatch = html.match(/<link [^>]*rel="canonical"[^>]*href="[^"]*pin\/(\d+)/i) ||
                           html.match(/<meta [^>]*property="og:url"[^>]*content="[^"]*pin\/(\d+)/i) ||
                           html.match(/pinterest\.com\/pin\/(\d+)/i) ||
                           html.match(/"pin_id":\s*"(\d+)"/i) ||
                           html.match(/"pins":\s*\{\s*"(\d+)"/i);
    if (canonicalMatch) return canonicalMatch[1];
  }
  return null;
}

function parsePinterestHtml(html, fallbackUrl = "") {
  let title = "Pinterest Pin";
  let author = "Pinterest Creator";
  let thumbnail = "";
  const formats = [];
  const photos = [];

  // 1. JSON-LD Strategy (Leaf snippet or generic ld+json)
  const ldMatches = [...html.matchAll(/<script [^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of ldMatches) {
    try {
      const ld = JSON.parse(m[1]);
      if (ld.headline && title === "Pinterest Pin") title = ld.headline.trim();
      if (ld.author?.name && author === "Pinterest Creator") author = ld.author.name.trim();

      if (ld.image) {
        const rawImgs = Array.isArray(ld.image) ? ld.image : [ld.image];
        for (const rawImg of rawImgs) {
          const imgUrl = typeof rawImg === "string" ? rawImg : (rawImg.url || rawImg.contentUrl);
          if (imgUrl && !photos.some((p) => p.url === imgUrl)) {
            const ext = imgUrl.toLowerCase().endsWith(".png") ? "png" : "jpg";
            photos.push({
              id: `pin_photo_${photos.length + 1}`,
              label: photos.length === 0 ? "Original Resolution Image" : `Original Image ${photos.length + 1}`,
              url: imgUrl,
              ext,
              type: "photo",
            });
          }
        }
      }

      const video = ld["@type"] === "VideoObject" ? ld : ld.video;
      if (video) {
        const vidUrl = typeof video === "string" ? video : (video.contentUrl || video.embedUrl);
        if (isVideoFile(vidUrl) && !formats.some((f) => f.url === vidUrl)) {
          formats.push({
            id: `pin_video_${formats.length + 1}`,
            label: "Pinterest Video (MP4)",
            quality: "HD 720p",
            type: "video",
            ext: "mp4",
            url: vidUrl,
          });
        }
      }
    } catch (_) {}
  }

  // 2. Embedded State (__PWS_INITIAL_PROPS__ / __PWS_DATA__)
  const stateMatches = [
    html.match(/<script [^>]*id="__PWS_INITIAL_PROPS__"[^>]*>([\s\S]*?)<\/script>/i),
    html.match(/<script [^>]*id="__PWS_DATA__"[^>]*>([\s\S]*?)<\/script>/i),
  ];
  for (const sm of stateMatches) {
    if (!sm) continue;
    try {
      const data = JSON.parse(sm[1]);
      const visited = new WeakSet();
      function findPins(obj, depth = 0) {
        if (!obj || depth > 8 || typeof obj !== "object" || visited.has(obj)) return;
        visited.add(obj);
        if (obj.images?.orig?.url || obj.videos?.video_list || obj.story_pin_data) {
          if (obj.title && title === "Pinterest Pin") title = obj.title.trim();
          if (obj.grid_title && title === "Pinterest Pin") title = obj.grid_title.trim();
          if (obj.pinner?.full_name && author === "Pinterest Creator") author = obj.pinner.full_name;
          else if (obj.pinner?.username && author === "Pinterest Creator") author = obj.pinner.username;

          // Original Resolution Image
          if (obj.images?.orig?.url) {
            const u = obj.images.orig.url;
            if (!photos.some((p) => p.url === u)) {
              photos.push({
                id: `pin_photo_${photos.length + 1}`,
                label: photos.length === 0 ? "Original Resolution Image" : `Original Image ${photos.length + 1}`,
                url: u,
                ext: u.toLowerCase().endsWith(".png") ? "png" : "jpg",
                type: "photo",
              });
            }
          }

          // HD Videos
          if (obj.videos?.video_list) {
            for (const [k, v] of Object.entries(obj.videos.video_list)) {
              if (isVideoFile(v?.url) && !formats.some((f) => f.url === v.url)) {
                formats.push({
                  id: `pin_video_${k}`,
                  label: `Pinterest Video (${k.replace(/^V_/, "")})`,
                  quality: k.replace(/^V_/, ""),
                  type: "video",
                  ext: "mp4",
                  url: v.url,
                });
              }
            }
          }

          // Story Pin / Carousel items
          if (obj.story_pin_data?.pages && Array.isArray(obj.story_pin_data.pages)) {
            for (const page of obj.story_pin_data.pages) {
              const pageImg = page.blocks?.[0]?.image?.images?.orig?.url;
              if (pageImg && !photos.some((p) => p.url === pageImg)) {
                photos.push({
                  id: `pin_photo_${photos.length + 1}`,
                  label: `Story Photo ${photos.length + 1}`,
                  url: pageImg,
                  ext: pageImg.toLowerCase().endsWith(".png") ? "png" : "jpg",
                  type: "photo",
                });
              }
            }
          }
        }
        for (const k of Object.keys(obj)) {
          findPins(obj[k], depth + 1);
        }
      }
      findPins(data);
    } catch (_) {}
  }

  // 3. Fallback Meta Tags
  if (title === "Pinterest Pin") {
    const ogTitle = html.match(/<meta [^>]*property="og:title"[^>]*content="([^"]+)"/i) ||
                    html.match(/<title>([^<]+)<\/title>/i);
    if (ogTitle) {
      title = decodeEntities(ogTitle[1]).replace(/\s*\|\s*Pinterest$/i, "").trim();
    }
  }

  const ogVideoRaw = html.match(/<meta [^>]*property="og:video(?::secure_url)?"[^>]*content="([^"]+)"/i)?.[1];
  const ogVideoUrl = decodeEntities(ogVideoRaw);
  if (isVideoFile(ogVideoUrl) && !formats.some((f) => f.url === ogVideoUrl)) {
    formats.push({
      id: "pin_video_og",
      label: "Pinterest Video (MP4)",
      quality: "HD 720p",
      type: "video",
      ext: "mp4",
      url: ogVideoUrl,
    });
  }

  // The page also holds related pins and interface graphics, so searching all of
  // it is only for pages without any structured data.
  const searchPage = !formats.length && !photos.length;

  // 4. Fallback Regex for i.pinimg.com/originals/ (CSS backgrounds are Pinterest's own)
  const origMatches = [...(searchPage ? html : "").matchAll(/(?<!url\(["']?)https:\/\/i\.pinimg\.com\/originals\/[a-zA-Z0-9_\-\/]+\.(?:jpg|png|webp)/gi)].map((m) => m[0]);
  for (const imgUrl of new Set(origMatches)) {
    if (imgUrl.includes("75x75") || imgUrl.includes("avatar")) continue;
    if (!photos.some((p) => p.url === imgUrl)) {
      photos.push({
        id: `pin_photo_${photos.length + 1}`,
        label: photos.length === 0 ? "Original Resolution Image" : `Original Image ${photos.length + 1}`,
        url: imgUrl,
        ext: imgUrl.toLowerCase().endsWith(".png") ? "png" : "jpg",
        type: "photo",
      });
    }
  }

  // 5. Fallback Regex for v.pinimg.com/videos/ and v1.pinimg.com/videos/
  const vidMatches = [...(searchPage ? html : "").matchAll(/https:\/\/v\d*\.pinimg\.com\/videos\/[a-zA-Z0-9_\-\/]+\.mp4/gi)].map((m) => m[0]);
  for (const vidUrl of new Set(vidMatches)) {
    if (!formats.some((f) => f.url === vidUrl)) {
      formats.push({
        id: `pin_video_${formats.length + 1}`,
        label: "Pinterest Video (MP4)",
        quality: "HD",
        type: "video",
        ext: "mp4",
        url: vidUrl,
      });
    }
  }

  if (photos.length > 0) {
    thumbnail = photos[0].url;
  }

  return {
    platform: "pinterest",
    title,
    author,
    thumbnail,
    duration: 0,
    formats,
    photos,
    hasPdfOption: photos.length > 1,
  };
}

export async function scrapePinterest(url, fetchClient) {
  const targetUrl = (url || "").trim();
  if (!targetUrl) {
    throw new Error("Invalid or empty Pinterest URL.");
  }

  let pinId = extractPinId(targetUrl);
  let html = "";

  // Server 1: Direct HTML page scraping (handles pin.it shortlinks automatically via native client follow)
  try {
    const pageHtml = await fetchClient({
      method: "GET",
      url: targetUrl,
      rawText: true,
      headers: {
        "User-Agent": CLIENT_UA,
        Accept: "text/html",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: "https://www.pinterest.com/",
      },
    }, "Pinterest Direct");

    html = typeof pageHtml === "string" ? pageHtml : JSON.stringify(pageHtml);

    if (html && html.length > 200) {
      if (!pinId) {
        pinId = extractPinId(targetUrl, html);
      }
      const parsed = parsePinterestHtml(html, targetUrl);
      if (parsed && (parsed.formats.length > 0 || parsed.photos.length > 0)) {
        return parsed;
      }
    }
  } catch (directErr) {
    console.warn("[Skyc Scraper] Pinterest Direct HTML fetch error:", directErr);
  }

  // Server 2: Official Pinterest Widget API (Works reliably without CORS issues)
  if (pinId) {
    try {
      const widgetData = await fetchClient({
        method: "GET",
        url: `https://widgets.pinterest.com/v3/pidgets/pins/info/?pin_ids=${pinId}`,
        headers: {
          "User-Agent": CLIENT_UA,
          Accept: "application/json",
          Referer: "https://www.pinterest.com/",
        },
      }, "Pinterest Widget API");

      const pin = widgetData?.data?.[0];
      if (pin && pin.images) {
        const photos = [];
        const formats = [];
        const bestImg = pin.images["564x"] || pin.images["237x"] || pin.images["236x"];
        if (bestImg?.url) {
          const origUrl = bestImg.url.replace(/\/\d+x\//, "/originals/");
          photos.push({
            id: "pin_photo_1",
            label: "Original Resolution Image",
            url: origUrl,
            ext: origUrl.toLowerCase().endsWith(".png") ? "png" : "jpg",
            type: "photo",
          });
        }

        if (pin.videos?.video_list) {
          for (const [k, v] of Object.entries(pin.videos.video_list)) {
            if (isVideoFile(v?.url) && !formats.some((f) => f.url === v.url)) {
              formats.push({
                id: `pin_video_${k}`,
                label: `Pinterest Video (${k.replace(/^V_/, "")})`,
                quality: k.replace(/^V_/, ""),
                type: "video",
                ext: "mp4",
                url: v.url,
              });
            }
          }
        }

        if (photos.length > 0 || formats.length > 0) {
          return {
            platform: "pinterest",
            title: pin.description?.trim() || pin.link || "Pinterest Pin",
            author: pin.pinner?.full_name || pin.pinner?.username || "Pinterest Creator",
            thumbnail: photos[0]?.url || "",
            duration: 0,
            formats,
            photos,
            hasPdfOption: photos.length > 1,
          };
        }
      }
    } catch (widgetErr) {
      console.warn("[Skyc Scraper] Pinterest Widget API error:", widgetErr);
    }
  }

  // Server 3: Official Pinterest oEmbed API
  try {
    const oembedData = await fetchClient({
      method: "GET",
      url: `https://www.pinterest.com/oembed.json?url=${encodeURIComponent(targetUrl)}`,
      headers: {
        "User-Agent": CLIENT_UA,
        Accept: "application/json",
        Referer: "https://www.pinterest.com/",
      },
    }, "Pinterest oEmbed API");

    if (oembedData?.thumbnail_url) {
      const orig = oembedData.thumbnail_url.replace(/\/\d+x\//, "/originals/");
      return {
        platform: "pinterest",
        title: oembedData.title?.trim() || "Pinterest Pin",
        author: oembedData.author_name || "Pinterest Creator",
        thumbnail: orig,
        duration: 0,
        formats: [],
        photos: [{
          id: "pin_photo_1",
          label: "Original Resolution Image",
          url: orig,
          ext: orig.toLowerCase().endsWith(".png") ? "png" : "jpg",
          type: "photo",
        }],
        hasPdfOption: false,
      };
    }
  } catch (oembedErr) {
    console.warn("[Skyc Scraper] Pinterest oEmbed API error:", oembedErr);
  }

  throw new Error("Pinterest media could not be extracted.");
}
