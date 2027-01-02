// src-scrapers/platforms/twitch.js
// Twitch clips publish their quality list through Twitch's public web GraphQL.
// The public web Client-ID is not an account credential, but it is not a
// documented contract either, so Twitch can change it or the query at any time.
import { finalError } from "../lib/http.js";
import { firstSuccess } from "../lib/retry.js";

const GQL_URL = "https://gql.twitch.tv/gql";
const CLIENT_ID = "ue6666qo983tsx6so1t0vnawi233wa";

const CLIP_QUERY = `query ClipsPage_VideoQualities($slug: ID!) {
  clip(slug: $slug) {
    id slug title durationSeconds thumbnailURL
    videoQualities { frameRate quality sourceURL }
    playbackAccessToken(params: { platform: "web", playerType: "site" }) { value signature }
  }
}`;

/** Accepts clips.twitch.tv/<slug>, twitch.tv/<channel>/clip/<slug> and mobile hosts. */
export function twitchClipSlug(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "";
  }
  const host = parsed.hostname.toLowerCase();
  if (host === "clips.twitch.tv" || host.endsWith(".clips.twitch.tv")) {
    return parsed.pathname.split("/").filter(Boolean)[0] || "";
  }
  const match = parsed.pathname.match(/\/clip\/([^/?#]+)/i);
  return match ? decodeURIComponent(match[1]) : "";
}

export async function scrapeTwitch(url, fetchClient) {
  const slug = twitchClipSlug(url);
  if (!slug) throw new Error("Use the link of a Twitch clip, for example clips.twitch.tv/<slug>.");

  return firstSuccess([
    ["Twitch", async () => {
      const res = await fetchClient({
        method: "POST",
        url: GQL_URL,
        headers: {
          "Client-ID": CLIENT_ID,
          "Content-Type": "application/json",
          Origin: "https://www.twitch.tv",
          Referer: "https://www.twitch.tv/",
        },
        data: { operationName: "ClipsPage_VideoQualities", query: CLIP_QUERY, variables: { slug } },
      }, "Twitch");
      const payload = typeof res === "string" ? JSON.parse(res) : res;
      const entry = Array.isArray(payload) ? payload[0] : payload;
      const clip = entry?.data?.clip;
      if (!clip) {
        const message = entry?.errors?.[0]?.message;
        if (/not found|does not exist|could not resolve/i.test(message || "")) {
          throw finalError("This Twitch clip is unavailable or has been deleted.");
        }
        throw new Error(message || "Twitch returned no clip data.");
      }

      const token = clip.playbackAccessToken;
      const signed = option => {
        const link = new URL(option.sourceURL);
        if (token?.signature && token?.value) {
          link.searchParams.set("sig", token.signature);
          link.searchParams.set("token", token.value);
        }
        return link.href;
      };
      const qualities = (clip.videoQualities || [])
        .filter(option => typeof option?.sourceURL === "string" && option.sourceURL.startsWith("https://"))
        .sort((a, b) => Number(b.quality) - Number(a.quality));

      if (!qualities.length) throw finalError("This Twitch clip has no downloadable video.");

      const formats = qualities.map((option, i) => {
        const quality = `${option.quality || "Source"}p`;
        return {
          id: `twitch_${clip.slug || slug}_${i + 1}`,
          label: `Video (${quality})`,
          quality,
          type: "video",
          ext: "mp4",
          url: signed(option),
        };
      });

      return {
        platform: "twitch",
        title: clip.title || "Twitch Clip",
        author: "Twitch",
        thumbnail: clip.thumbnailURL || "",
        duration: Math.round(Number(clip.durationSeconds) || 0),
        formats,
        photos: [],
      };
    }],
  ], "Twitch");
}
