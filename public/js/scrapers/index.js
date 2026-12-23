// public/js/scrapers/index.js
import { scraperFetch } from "./httpHelper.js";

export const BUNDLED_SCRAPER_VERSION = 4;
if (typeof window !== "undefined") {
  window.__SKYC_BUNDLED_SCRAPER_VERSION__ = BUNDLED_SCRAPER_VERSION;
}

export function activeScraperVersion() {
  const version = Number(localStorage.getItem("skyc_active_scraper_version"));
  return Number.isSafeInteger(version) ? Math.max(BUNDLED_SCRAPER_VERSION, version) : BUNDLED_SCRAPER_VERSION;
}

export async function verifyScraper(bytes, expected) {
  if (typeof expected !== "string" || !/^[a-f0-9]{64}$/i.test(expected)) {
    throw new Error("Invalid scraper SHA-256");
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  if (hash !== expected.toLowerCase()) throw new Error("Scraper SHA-256 mismatch");
}

let _engineInstance = null;

/**
 * Loads the active scraper engine (either from bundled engine or OTA hot-patch)
 */
export async function getScraperEngine() {
  if (_engineInstance) return _engineInstance;

  const globalObj = typeof window !== "undefined" ? window : globalThis;

  if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
    try {
      const activeVer = parseInt(localStorage.getItem("skyc_active_scraper_version") || "0", 10);
      if (activeVer < BUNDLED_SCRAPER_VERSION) {
        // Clear stale cached scraper hot-patches
        localStorage.removeItem("skyc_patched_scraper_bin");
        localStorage.removeItem("skyc_active_scraper_version");
        localStorage.removeItem("skyc_active_scraper_hash");
      } else {
        const patchedScript = localStorage.getItem("skyc_patched_scraper_bin");
        if (patchedScript) {
          await verifyScraper(new TextEncoder().encode(patchedScript), localStorage.getItem("skyc_active_scraper_hash"));
          const otaFunction = new Function("exports", patchedScript);
          const otaExports = {};
          otaFunction(otaExports);
          if (otaExports.__SkycScraperEngine?.extractMedia || globalObj.__SkycScraperEngine?.extractMedia) {
            _engineInstance = otaExports.__SkycScraperEngine || globalObj.__SkycScraperEngine;
            return _engineInstance;
          }
        }
      }
    } catch (otaErr) {
      console.warn("[Skyc] OTA Patch loader error:", otaErr);
    }
  }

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
