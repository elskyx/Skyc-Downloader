// src-scrapers/lib/html.js

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(text) {
  return String(text ?? "").replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (match, hex, dec, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? match;
    const code = parseInt(hex || dec, hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

/** Reads one attribute of the first tag that `pattern` matches. */
export function attribute(html, pattern, name) {
  const tag = html.match(pattern)?.[0];
  const match = tag?.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return decodeEntities(match?.[1] ?? match?.[2]);
}

export function metaContent(html, property) {
  return attribute(html, new RegExp(`<meta[^>]+(?:property|name)="${property}"[^>]*>`, "i"), "content").trim();
}

export function textOf(html) {
  return decodeEntities(String(html ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** First object in a parsed JSON tree that satisfies the test. */
export function findObject(value, test) {
  if (!value || typeof value !== "object") return null;
  if (!Array.isArray(value) && test(value)) return value;
  for (const child of Object.values(value)) {
    const found = findObject(child, test);
    if (found) return found;
  }
  return null;
}

/** Searches the JSON data blocks of a page, skipping blocks without `marker`. */
export function findInPageData(html, marker, test) {
  for (const [, json] of html.matchAll(/<script[^>]+type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) {
    if (!json.includes(marker)) continue;
    try {
      const found = findObject(JSON.parse(json), test);
      if (found) return found;
    } catch {
      // A truncated block does not make the others unusable.
    }
  }
  return null;
}
