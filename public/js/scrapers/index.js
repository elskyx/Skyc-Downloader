// public/js/scrapers/index.js
import { scraperFetch } from "./httpHelper.js";

export const BUNDLED_SCRAPER_VERSION = 4;
if (typeof window !== "undefined") {
  window.__SKYC_BUNDLED_SCRAPER_VERSION__ = BUNDLED_SCRAPER_VERSION;
}

let _engineInstance = null;

/** Skyc 1.8.95 and older stored downloaded code under these keys. It is never run again. */
const OLD_PATCH_KEYS = ["skyc_patched_scraper_bin", "skyc_active_scraper_version", "skyc_active_scraper_hash"];

/**
 * Loads the scraper engine that ships with the app. Code from the internet is never run.
 */
export async function getScraperEngine() {
  if (_engineInstance) return _engineInstance;

  if (typeof localStorage !== "undefined" && typeof localStorage.removeItem === "function") {
    try {
      OLD_PATCH_KEYS.forEach(key => localStorage.removeItem(key));
    } catch (_) {}
  }

  const globalObj = typeof window !== "undefined" ? window : globalThis;

  if (globalObj.__SkycScraperEngine?.extractMedia) {
    _engineInstance = globalObj.__SkycScraperEngine;
    return _engineInstance;
  }

  try {
    const mod = await import("./bundle.js");
    const engine = mod?.default || mod?.__SkycScraperEngine || globalObj.__SkycScraperEngine;
    if (engine?.extractMedia) {
      _engineInstance = engine;
      return _engineInstance;
    }
  } catch (loadErr) {
    console.warn("[Skyc] Dynamic bundle load error:", loadErr);
  }

  if (typeof process !== "undefined" && process.versions?.node) {
    try {
      const fs = await import("fs");
      const path = await import("path");
      const url = await import("url");
      const currentDir = path.dirname(url.fileURLToPath(import.meta.url));
      const bundlePath = path.join(currentDir, "bundle.js");
      if (fs.existsSync(bundlePath)) {
        const code = fs.readFileSync(bundlePath, "utf-8");
        const fn = new Function("module", "exports", "globalThis", `${code}\nreturn globalThis.__SkycScraperEngine;`);
        const exports = {};
        const engine = fn({ exports }, exports, globalObj);
        if (engine?.extractMedia) {
          _engineInstance = engine;
          return _engineInstance;
        }
      }
    } catch (nodeErr) {
      console.warn("[Skyc] Node loader error:", nodeErr);
    }
  }

  throw new Error("Skyc Scraper Engine not loaded. Please restart the app.");
}

/**
 * Public wrapper for media extraction
 */
export async function analyzeUrl(url) {
  const engine = await getScraperEngine();
  return await engine.extractMedia(url, scraperFetch);
}
