// src-scrapers/platforms/twitter.js
import { fetchJson, finalError, numberedTitle } from "../lib/http.js";
import { firstSuccess } from "../lib/retry.js";

function videoOptions(video, number, total, title) {
  const name = total > 1 ? `Video ${number}` : "Video";
  const extra = total > 1 ? { title: numberedTitle(title, `video ${number}`) } : {};
  const files = (video.formats || [])
    .filter(file => file.container === "mp4" && file.url)
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  if (!files.length) files.push({ url: video.url });

  return files.map((file, i) => {
    const size = file.url?.match(/\/(\d+)x(\d+)\//);
    const height = size ? Math.min(+size[1], +size[2]) : i === 0 ? Math.min(video.width || 0, video.height || 0) : 0;
    const quality = height ? `${height}p` : i === 0 ? "Best" : "Lower quality";
    return {
      id: `twitter_video_${number}_${i + 1}`, label: `${name} (${quality})`, quality,
      type: "video", ext: "mp4", url: file.url, ...extra,
    };
  });
}

function describe({ text, name, handle, avatar, videos, photos }) {
  if (!videos.length && !photos.length) throw finalError("This X post has no photo or video.");
  const title = (text || "").replace(/\s*https:\/\/t\.co\/\S+/g, "").trim() || "X Post";
  return {
    platform: "twitter",
    title,
    author: handle ? `${name || handle} (@${handle})` : name || "X",
    authorAvatar: avatar || "",
    thumbnail: videos[0]?.thumbnail_url || photos[0] || "",
    duration: Math.round(videos[0]?.duration || 0),
    formats: videos.flatMap((video, i) => videoOptions(video, i + 1, videos.length, title)),
    photos: photos.map((url, i) => ({ id: `twitter_photo_${i + 1}`, label: `Photo ${i + 1}`, url, ext: "jpg", type: "photo" })),
  };
}

async function viaFxTwitter(id, fetchClient) {
  const post = (await fetchJson(fetchClient, `https://api.fxtwitter.com/status/${id}`, "FxTwitter"))?.tweet;
  if (!post) throw new Error("FxTwitter returned no post.");
  return describe({
    text: post.text,
    name: post.author?.name,
    handle: post.author?.screen_name,
    avatar: post.author?.avatar_url,
    videos: post.media?.videos || [],
    photos: (post.media?.photos || []).map(photo => photo.url).filter(Boolean),
  });
}

async function viaVxTwitter(id, fetchClient) {
  const post = await fetchJson(fetchClient, `https://api.vxtwitter.com/status/${id}`, "VxTwitter");
  const media = Array.isArray(post?.media_extended) ? post.media_extended : [];
  if (!post?.tweetID) throw new Error("VxTwitter returned no post.");
  return describe({
    text: post.text,
    name: post.user_name,
    handle: post.user_screen_name,
    avatar: post.user_profile_image_url,
    videos: media.filter(item => item.type !== "image" && item.url).map(item => ({
      url: item.url, width: item.size?.width, height: item.size?.height,
      thumbnail_url: item.thumbnail_url, duration: (item.duration_millis || 0) / 1000,
    })),
    photos: media.filter(item => item.type === "image" && item.url).map(item => item.url),
  });
}

export async function scrapeTwitter(url, fetchClient) {
  const id = url.match(/status(?:es)?\/(\d+)/i)?.[1];
  if (!id) throw new Error("Use the link of an X post, for example x.com/name/status/123.");
  return firstSuccess([
    ["fxtwitter", () => viaFxTwitter(id, fetchClient)],
    ["vxtwitter", () => viaVxTwitter(id, fetchClient)],
  ], "X");
}
