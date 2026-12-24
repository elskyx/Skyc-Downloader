// The app runs only the scraper code it ships with, never code stored by an older version.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

test("a stored scraper patch is deleted, not run", async () => {
  // A patch Skyc 1.8.95 would have run: valid hash and a higher version.
  const patch = "globalThis.patchRan = true; globalThis.__SkycScraperEngine = { extractMedia() {} };";
  const stored = new Map([
    ["skyc_patched_scraper_bin", patch],
    ["skyc_active_scraper_version", "999"],
    ["skyc_active_scraper_hash", createHash("sha256").update(patch).digest("hex")],
    ["skyc_history", "[]"],
  ]);
  globalThis.localStorage = {
    getItem: key => stored.get(key) ?? null,
    removeItem: key => stored.delete(key),
  };
  const bundled = { extractMedia() {} };
  globalThis.__SkycScraperEngine = bundled;

  const { getScraperEngine } = await import("../public/js/scrapers/index.js");
  const engine = await getScraperEngine();

  assert.equal(globalThis.patchRan, undefined, "the stored patch was run");
  assert.equal(engine, bundled);
  assert.deepEqual([...stored.keys()], ["skyc_history"]);
});
