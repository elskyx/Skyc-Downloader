// src-scrapers/platforms/threads.js
import { fetchPage, fetchPageWithUrl, finalError } from "../lib/http.js";
import { metaContent } from "../lib/html.js";
import { describePost, findPost } from "../lib/metaPost.js";
import { withRetry } from "../lib/retry.js";

const codeOf = url => url.match(/\/(?:post|t)\/([A-Za-z0-9_-]+)/)?.[1];

export async function scrapeThreads(url, fetchClient) {
  return withRetry(async () => {
    let code = codeOf(url);
    let html;
    if (code) {
      html = await fetchPage(fetchClient, url, "Threads");
    } else {
      const page = await fetchPageWithUrl(fetchClient, url, "Threads");
      html = page.html;
      code = codeOf(page.url) || codeOf(metaContent(html, "og:url"));
    }
    if (!code) throw finalError("Use the link of a Threads post.");

    const post = findPost(html, code);
    if (!post) throw new Error("Threads did not show this post to visitors. It may be private or deleted.");
    const media = describePost(post, "threads", "Threads Post");
    if (!media) throw finalError("This Threads post has no photo or video.");
    return media;
  }, { label: "Threads" });
}
