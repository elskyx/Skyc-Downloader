import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const web = readFileSync(new URL("../public/js/modules/update.js", import.meta.url), "utf8");
const android = readFileSync(
  new URL("../android/app/src/main/assets/public/js/modules/update.js", import.meta.url),
  "utf8",
);

test("repo-commit update modal primary button updates the app, not views the commit", () => {
  assert.match(web, /downloadLabel: "Update Now"/);
  assert.doesNotMatch(web, /View Commit & Changes/);
  // Primary URL comes from the platform installer asset, releases page as fallback.
  assert.match(web, /pickReleaseAsset\(releaseData\)\.asset\?\.browser_download_url/);
  assert.match(web, /releases`/);
  // Commit page stays on the secondary button via releaseUrl.
  assert.match(web, /releaseUrl: commitData\.html_url/);
});

test("android mirror of update.js stays in sync", () => {
  assert.equal(android, web);
});
