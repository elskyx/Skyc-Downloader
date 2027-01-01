import { test } from "node:test";
import assert from "node:assert/strict";

function makeEl(id = "", tag = "div") {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const children = [];
  let innerHtml = "";
  let cachedQueryCards = [];
  const el = {
    id,
    tagName: tag.toUpperCase(),
    value: "",
    textContent: "",
    src: "",
    referrerPolicy: "",
    disabled: false,
    style: {
      removeProperty(k) {
        delete this[k];
      },
    },
    attrs,
    children,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    async dispatch(ev, eventObj = {}) {
      const fns = listeners.get(ev) || [];
      for (const fn of fns) {
        await fn({ preventDefault() {}, ...eventObj });
      }
      if (ev === "click" && typeof el.onclick === "function") {
        await el.onclick(eventObj);
      }
    },
    click() {
      return el.dispatch("click");
    },
    focus() {},
    scrollIntoView() {},
    appendChild(child) {
      children.push(child);
      return child;
    },
    remove() {},
    get innerHTML() {
      return innerHtml;
    },
    set innerHTML(html) {
      innerHtml = String(html);
      const matches = [...innerHtml.matchAll(/data-idx="(\d+)"/g)];
      cachedQueryCards = matches.map((m) => {
        const card = makeEl("", "div");
        card.setAttribute("data-idx", m[1]);
        const qualitySpan = makeEl("", "span");
        const typeSpan = makeEl("", "span");
        card.querySelector = (sel) => {
          if (sel === ".format-quality-label" || sel === "span") return qualitySpan;
          if (sel === ".format-type-label") return typeSpan;
          return makeEl("", "span");
        };
        card._qualitySpan = qualitySpan;
        card._typeSpan = typeSpan;
        return card;
      });
    },
    querySelectorAll(sel) {
      if (sel === ".format-option-card") return cachedQueryCards;
      return [];
    },
    querySelector(sel) {
      if (sel === ".format-option-card") return cachedQueryCards[0] || null;
      return null;
    },
  };
  return el;
}

function makeDoc(ids) {
  const byId = new Map(ids.map((id) => [id, makeEl(id)]));
  const docListeners = new Map();
  const body = makeEl("body", "body");
  const document = {
    body,
    documentElement: { dataset: {} },
    getElementById: (id) => byId.get(id) || null,
    querySelectorAll: () => [],
    querySelector: () => null,
    createElement: (tag) => makeEl("", tag),
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, []);
      docListeners.get(ev).push(fn);
    },
    async dispatch(ev) {
      for (const fn of docListeners.get(ev) || []) {
        await fn();
      }
    },
  };
  return { document, byId };
}

function flushMicrotasks() {
  return new Promise((r) => setTimeout(r, 25));
}

let currentExtract = async () => {
  throw new Error("Unexpected extractMedia call");
};

test("download.js DOM flow cleans &nbsp;, scopes no-referrer to Pixiv, and updates carousel slides", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevNav = globalThis.navigator;
  const prevLS = globalThis.localStorage;
  const store = new Map();

  const { document, byId } = makeDoc([
    "analyzeBtn",
    "composerUrlInput",
    "composerClearBtn",
    "composerRetryBtn",
    "composerStatusBanner",
    "composerStatusText",
    "resultCardContainer",
    "resultTitle",
    "resultAuthor",
    "resultPlatformBadge",
    "resultThumbImg",
    "resultFormatsGrid",
    "resultCarouselWrapper",
    "compilePdfBtn",
    "carouselSlideImg",
    "carouselDots",
    "carouselPrevBtn",
    "carouselNextBtn",
  ]);

  let nextResult = {
    platform: "pixiv",
    title: "Sky&nbsp;Art&#160;Work",
    author: "Artist&nbsp;One",
    thumbnail: "https://i.pximg.net/img-master/img/123.jpg",
    formats: [{ label: "Original&nbsp;&nbsp;JPG", quality: "Original", ext: "jpg", type: "photo", url: "https://i.pximg.net/1.jpg" }],
    photos: [
      { label: "Page&nbsp;1", ext: "jpg", type: "photo", url: "https://i.pximg.net/1.jpg" },
      { label: "Page&nbsp;2", ext: "jpg", type: "photo", url: "https://cdn.example.com/2.jpg" },
    ],
  };

  currentExtract = async () => nextResult;
  globalThis.document = document;
  globalThis.window = {
    __SkycScraperEngine: { extractMedia: (...args) => currentExtract(...args) },
  };
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });

  try {
    const { initDownloadController } = await import("../public/js/modules/download.js?flow=1");
    initDownloadController();

    const input = byId.get("composerUrlInput");
    input.value = "https://www.pixiv.net/artworks/12345";
    await byId.get("analyzeBtn").click();
    await flushMicrotasks();

    assert.equal(byId.get("resultTitle").textContent, "Sky Art Work");
    assert.equal(byId.get("resultAuthor").textContent, "Artist One");
    assert.equal(byId.get("resultThumbImg").referrerPolicy, "no-referrer");
    assert.equal(byId.get("resultCardContainer").classList.contains("visible"), true);

    const cards = byId.get("resultFormatsGrid").querySelectorAll(".format-option-card");
    assert.equal(cards[0]._qualitySpan.textContent, "Original JPG");
    assert.equal(cards[1]._qualitySpan.textContent, "Page 1");

    // Carousel slide 0 is Pixiv (no-referrer), slide 1 is non-Pixiv (cleared).
    assert.equal(byId.get("carouselSlideImg").referrerPolicy, "no-referrer");
    await byId.get("carouselNextBtn").click();
    assert.equal(byId.get("carouselSlideImg").src, "https://cdn.example.com/2.jpg");
    assert.equal(byId.get("carouselSlideImg").referrerPolicy, "");

    // Non-Pixiv thumbnail clears referrerPolicy.
    nextResult = {
      platform: "instagram",
      title: "Clip",
      author: "Creator",
      thumbnail: "https://scontent.cdninstagram.com/thumb.jpg",
      formats: [{ label: "HD MP4", ext: "mp4", type: "video", url: "https://cdn.example.com/v.mp4" }],
      photos: [],
    };
    input.value = "https://www.instagram.com/reel/abc/";
    await byId.get("analyzeBtn").click();
    await flushMicrotasks();
    assert.equal(byId.get("resultThumbImg").referrerPolicy, "");
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.localStorage = prevLS;
    if (prevNav === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, "navigator", { value: prevNav, configurable: true });
  }
});

test("share.js DOMContentLoaded flow sanitizes Pixiv fields and downloads via async bridge", async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevNav = globalThis.navigator;
  const prevLS = globalThis.localStorage;
  const prevSetTimeout = globalThis.setTimeout;
  const scheduled = [];
  let closed = false;
  const store = new Map();
  const bridgeCalls = [];

  globalThis.setTimeout = (fn, ms, ...args) => {
    const id = prevSetTimeout(() => fn(...args), ms);
    if (ms >= 1000) {
      scheduled.push({ id, ms, fn });
    }
    return id;
  };

  const { document, byId } = makeDoc([
    "shareStatusBox",
    "sharePreviewBox",
    "shareCloseBtn",
    "shareDownloadBtn",
    "shareTitle",
    "shareAuthor",
    "shareThumb",
    "shareFormatsContainer",
  ]);

  currentExtract = async () => ({
    platform: "pixiv",
    title: "Shared&nbsp;Artwork",
    author: "Pixiv&#160;User",
    thumbnail: "https://i.pximg.net/c/250x250/img.jpg",
    formats: [],
    photos: [{ label: "Full&nbsp;Res", ext: "jpg", type: "photo", url: "https://i.pximg.net/full.jpg" }],
  });

  globalThis.document = document;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  globalThis.window = {
    location: { search: "" },
    __SKYC_SHARED_URL__: "https://www.pixiv.net/artworks/999",
    __SkycScraperEngine: { extractMedia: (...args) => currentExtract(...args) },
    SkycShare: {
      close() {
        closed = true;
      },
    },
    SkycNativeHttp: {
      downloadFileNativeAsync(id, json) {
        bridgeCalls.push(JSON.parse(json));
        prevSetTimeout(() => {
          globalThis.window.__skycNativeResolve(
            id,
            JSON.stringify({
              success: true,
              path: "/storage/emulated/0/Pictures/Skyc/Shared.jpg",
              filename: "Shared.jpg",
              fileSize: 2048,
            }),
          );
        }, 5);
      },
      scanFile() {},
    },
  };
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });

  try {
    await import("../public/js/share.js?flow=1");
    await document.dispatch("DOMContentLoaded");
    await flushMicrotasks();

    assert.equal(byId.get("shareStatusBox").style.display, "none");
    assert.equal(byId.get("sharePreviewBox").style.display, "flex");
    assert.equal(byId.get("shareTitle").textContent, "Shared Artwork");
    assert.equal(byId.get("shareAuthor").textContent, "Pixiv User");
    assert.equal(byId.get("shareThumb").referrerPolicy, "no-referrer");

    const cards = byId.get("shareFormatsContainer").querySelectorAll(".format-option-card");
    assert.equal(cards[0]._qualitySpan.textContent, "Full Res");

    await byId.get("shareDownloadBtn").click();
    await flushMicrotasks();
    assert.equal(bridgeCalls.length, 1);
    assert.equal(bridgeCalls[0].url, "https://i.pximg.net/full.jpg");

    const closeTimer = scheduled.find((t) => t.ms === 1200);
    assert.ok(closeTimer, "expected auto-close timer after download");
    closeTimer.fn();
    assert.equal(closed, true);
  } finally {
    for (const t of scheduled) clearTimeout(t.id);
    globalThis.setTimeout = prevSetTimeout;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.localStorage = prevLS;
    if (prevNav === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, "navigator", { value: prevNav, configurable: true });
  }
});
