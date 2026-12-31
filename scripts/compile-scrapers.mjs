// scripts/compile-scrapers.mjs
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

async function build() {
  console.log("⚡ Compiling Skyc Scrapers...");

  const outPublic = path.join(rootDir, "public", "js", "scrapers", "bundle.js");
  const outCli = path.join(rootDir, "cli", "bundle.js");

  fs.mkdirSync(path.dirname(outPublic), { recursive: true });
  fs.mkdirSync(path.dirname(outCli), { recursive: true });

  const esbuild = await import("esbuild");
  await esbuild.build({
    entryPoints: [path.join(rootDir, "src-scrapers", "index.js")],
    bundle: true,
    format: "iife",
    globalName: "__SkycScraperEngine",
    outfile: outPublic,
    minify: false,
    sourcemap: false,
    platform: "neutral",
    footer: {
      js: "\nif (typeof module !== 'undefined' && module.exports) { module.exports = __SkycScraperEngine; }\nif (typeof window !== 'undefined') { window.__SkycScraperEngine = __SkycScraperEngine; }\nif (typeof globalThis !== 'undefined') { globalThis.__SkycScraperEngine = __SkycScraperEngine; }\n",
    },
  });
  const compiledCode = fs.readFileSync(outPublic, "utf-8");

  // Keep the bundled loader and OTA manifest on the same version.
  await import("../public/js/scrapers/bundle.js");
  const engine = globalThis.__SkycScraperEngine;
  const { BUNDLED_SCRAPER_VERSION } = await import("../public/js/scrapers/index.js");
  if (!engine?.SCRAPER_VERSION || engine.SCRAPER_VERSION !== BUNDLED_SCRAPER_VERSION) {
    throw new Error("Bundled scraper and loader versions differ");
  }

  // Copy bundle to CLI
  fs.writeFileSync(outCli, compiledCode, "utf-8");

  // Compute SHA-256
  const hash = crypto.createHash("sha256").update(compiledCode).digest("hex");
  const manifest = {
    version: engine.SCRAPER_VERSION,
    sha256: hash,
    size: Buffer.byteLength(compiledCode, "utf-8"),
    updatedAt: Date.now(),
  };

  const manifestStr = JSON.stringify(manifest, null, 2);
  fs.writeFileSync(path.join(rootDir, "public", "scrapers-version.json"), manifestStr);
  fs.writeFileSync(path.join(rootDir, "cli", "scrapers-version.json"), manifestStr);

  console.log(`✅ Scraper bundle and manifest created successfully!`);
  console.log(`📦 SHA256: ${hash}`);
  console.log(`📊 Size: ${(manifest.size / 1024).toFixed(2)} KB`);
}

build().catch((err) => {
  console.error("❌ Failed to compile scrapers:", err);
  process.exit(1);
});
