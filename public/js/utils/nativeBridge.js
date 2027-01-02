// public/js/utils/nativeBridge.js
let nextReqId = 0;
const pending = new Map();

function ensureResolver() {
  if (typeof window === "undefined") return;
  if (typeof window.__skycNativeResolve !== "function") {
    window.__skycNativeResolve = (id, rawJson) => {
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      clearTimeout(entry.timer);
      entry.resolve(rawJson);
    };
  }
}

/**
 * Calls an async @JavascriptInterface method on window.SkycNativeHttp when
 * available, falling back to the legacy synchronous method on older shells.
 * Returns null if neither method is present.
 */
export function callNativeHttp(asyncMethod, syncMethod, payload, timeoutMs = 180_000) {
  const bridge = typeof window !== "undefined" ? window.SkycNativeHttp : null;
  if (!bridge) return null;

  if (typeof bridge[asyncMethod] === "function") {
    ensureResolver();
    return new Promise((resolve, reject) => {
      const id = `skyc_${Date.now()}_${++nextReqId}`;
      const timer = setTimeout(() => {
        if (pending.delete(id)) {
          reject(new Error(`Native call ${asyncMethod} timed out`));
        }
      }, timeoutMs);
      pending.set(id, { resolve, timer });
      try {
        bridge[asyncMethod](id, payload);
      } catch (err) {
        pending.delete(id);
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  if (typeof bridge[syncMethod] === "function") {
    return Promise.resolve().then(() => bridge[syncMethod](payload));
  }

  return null;
}

/**
 * Returns true if the Android native bridge exposes either the async or sync method.
 */
export function hasNativeHttpMethod(asyncMethod, syncMethod) {
  const bridge = typeof window !== "undefined" ? window.SkycNativeHttp : null;
  return Boolean(bridge && (typeof bridge[asyncMethod] === "function" || typeof bridge[syncMethod] === "function"));
}
