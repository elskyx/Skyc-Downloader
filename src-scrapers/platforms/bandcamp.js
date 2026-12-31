// src-scrapers/platforms/bandcamp.js
import { fetchPage, finalError } from "../lib/http.js";
import { attribute } from "../lib/html.js";
import { withRetry } from "../lib/retry.js";

export async function scrapeBandcamp(url, fetchClient) {
  return withRetry(async () => {
    const html = await fetchPage(fetchClient, url, "Bandcamp");
    const data = attribute(html, /<[^>]+\sdata-tralbum="[^"]*"[^>]*>/i, "data-tralbum");
    if (!data) throw new Error("Bandcamp did not return a track or album page.");

    const release = JSON.parse(data);
    const tracks = (release.trackinfo || []).filter(track => /^https?:\/\//i.test(track?.file?.["mp3-128"]));
    if (!tracks.length) throw finalError("This Bandcamp release has no public stream.");

    const single = tracks.length === 1;
    const title = (single ? tracks[0].title : release.current?.title) || "Bandcamp Release";
    return {
      platform: "bandcamp",
      title,
      author: release.artist || "Bandcamp Artist",
      thumbnail: release.art_id ? `https://f4.bcbits.com/img/a${release.art_id}_10.jpg` : "",
      duration: Math.round(tracks[0].duration || 0),
      formats: tracks.map((track, i) => ({
        id: `bandcamp_mp3_${i + 1}`,
        label: single ? "Audio (MP3 128kbps)" : `${track.track_num || i + 1}. ${track.title || "Track"} (MP3 128kbps)`,
        quality: "128kbps",
        type: "audio",
        ext: "mp3",
        url: track.file["mp3-128"],
        ...(!single && { title: `${track.track_num || i + 1}. ${track.title || "Track"} - ${title}` }),
      })),
      photos: [],
    };
  }, { label: "Bandcamp" });
}
