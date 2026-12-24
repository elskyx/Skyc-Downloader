// src-scrapers/platforms/applemusic.js
// Full Apple Music tracks are DRM protected. Apple's public catalogue offers a
// 30-second AAC preview, and that is what Skyc saves.
import { fetchJson, finalError } from "../lib/http.js";
import { firstSuccess } from "../lib/retry.js";

export async function scrapeAppleMusic(url, fetchClient) {
  const link = new URL(url);
  const id = link.searchParams.get("i") || link.pathname.match(/\/song\/(?:[^/]+\/)?(\d+)/)?.[1];
  if (!id) throw new Error("Use the link of a single Apple Music song.");
  const country = link.pathname.match(/^\/([a-z]{2})\//i)?.[1] || "us";

  return firstSuccess([["catalogue", async () => {
    const res = await fetchJson(fetchClient, `https://itunes.apple.com/lookup?id=${id}&country=${country}`, "Apple Music");
    const song = res?.results?.[0];
    if (!song?.previewUrl) throw finalError("Apple Music has no public preview for this song.");
    return {
      platform: "applemusic",
      title: `${song.trackName || "Apple Music Song"} (Preview)`,
      author: song.artistName || "Apple Music",
      thumbnail: (song.artworkUrl100 || "").replace("100x100", "600x600"),
      duration: 30,
      formats: [{
        id: "apple_preview", label: "Official 30-second preview (M4A)", quality: "Preview",
        type: "audio", ext: "m4a", url: song.previewUrl,
      }],
      photos: [],
    };
  }]], "Apple Music");
}
