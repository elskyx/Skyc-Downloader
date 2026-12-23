// src-scrapers/platforms/spotify.js
// Full Spotify tracks are DRM protected. Spotify publishes an MP3 preview of
// about 30 seconds in its embed player, and that is what Skyc saves.
import { fetchPage, finalError } from "../lib/http.js";
import { firstSuccess } from "../lib/retry.js";

export async function scrapeSpotify(url, fetchClient) {
  const id = url.match(/track[/:]([A-Za-z0-9]{10,})/)?.[1];
  if (!id) throw new Error("Use the link of a single Spotify track.");

  return firstSuccess([["embed", async () => {
    const html = await fetchPage(fetchClient, `https://open.spotify.com/embed/track/${id}`, "Spotify");
    const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
    const track = json && JSON.parse(json).props?.pageProps?.state?.data?.entity;
    if (!track) throw new Error("Spotify returned no track data.");
    if (!track.audioPreview?.url) throw finalError("Spotify has no public preview for this track.");

    const name = track.name || track.title || "Spotify Track";
    const covers = [...(track.visualIdentity?.image || [])].sort((a, b) => (b.maxWidth || 0) - (a.maxWidth || 0));
    return {
      platform: "spotify",
      title: `${name} (Preview)`,
      author: (track.artists || []).map(artist => artist.name).filter(Boolean).join(", ") || "Spotify",
      thumbnail: covers[0]?.url || "",
      duration: 30,
      formats: [{
        id: "spotify_preview", label: "Official 30-second preview (MP3)", quality: "Preview",
        type: "audio", ext: "mp3", url: track.audioPreview.url,
      }],
      photos: [],
    };
  }]], "Spotify");
}
