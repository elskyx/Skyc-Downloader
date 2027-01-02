import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("bgAnimation caps DPR on touch, avoids shadowBlur, pauses when hidden, and stops on none", async () => {
  let shadowBlurUsed = false;
  let drawImageCalls = 0;
  let rafCb = null;
  let rafId = 1;
  const docListeners = {};

  const makeCtx = () => ({
    setTransform() {},
    clearRect() {},
    fillRect() {},
    createRadialGradient() {
      return { addColorStop() {} };
    },
    drawImage() {
      drawImageCalls += 1;
    },
    set shadowBlur(v) {
      if (v > 0) shadowBlurUsed = true;
    },
    set globalAlpha(_) {},
    set fillStyle(_) {},
  });
  const makeCanvas = () => ({ width: 0, height: 0, style: {}, getContext: () => makeCtx() });
  const mainCanvas = makeCanvas();

  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevObs = globalThis.MutationObserver;
  const prevLS = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;

  const store = new Map([["skyc_ambient_animation", "fireflies"]]);
  globalThis.document = {
    hidden: false,
    documentElement: { getAttribute: () => "dark" },
    getElementById: (id) => (id === "ambientCanvas" ? mainCanvas : null),
    createElement: (tag) => (tag === "canvas" ? makeCanvas() : {}),
    addEventListener: (k, fn) => {
      docListeners[k] = fn;
    },
  };
  globalThis.window = {
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 3,
    matchMedia: (q) => ({ matches: q.includes("coarse"), addEventListener() {} }),
    addEventListener() {},
  };
  globalThis.MutationObserver = class {
    observe() {}
  };
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  globalThis.requestAnimationFrame = (cb) => {
    rafCb = cb;
    return rafId++;
  };
  globalThis.cancelAnimationFrame = () => {
    rafCb = null;
  };

  try {
    const mod = await import("../public/js/modules/bgAnimation.js");
    mod.initBgAnimation();
    assert.equal(mainCanvas.width, Math.round(390 * 1.5));
    assert.equal(typeof rafCb, "function");

    const frame = rafCb;
    rafCb = null;
    frame(100);
    assert.equal(shadowBlurUsed, false);
    assert.equal(drawImageCalls, 22);

    globalThis.document.hidden = true;
    docListeners.visibilitychange();
    assert.equal(rafCb, null);

    globalThis.document.hidden = false;
    docListeners.visibilitychange();
    assert.equal(typeof rafCb, "function");

    mod.setBgAnimationMode("none");
    assert.equal(rafCb, null);
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.MutationObserver = prevObs;
    globalThis.localStorage = prevLS;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancel;
  }
});

test("android mirror of bgAnimation.js stays in sync", () => {
  const web = readFileSync(new URL("../public/js/modules/bgAnimation.js", import.meta.url), "utf8");
  const android = readFileSync(
    new URL("../android/app/src/main/assets/public/js/modules/bgAnimation.js", import.meta.url),
    "utf8",
  );
  assert.equal(android, web);
});
