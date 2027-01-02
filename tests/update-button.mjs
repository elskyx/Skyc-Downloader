import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function setupEnv(buildCommit = "fa3241f") {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  globalThis.document = {
    documentElement: { dataset: { build: buildCommit } },
    getElementById: () => null,
    querySelectorAll: () => [],
    createElement: () => ({
      className: "",
      style: {},
      textContent: "",
      classList: { add() {}, remove() {}, contains: () => false },
      setAttribute() {},
      remove() {},
    }),
    body: { appendChild: (el) => el },
  };
  globalThis.window = { SkycNativeHttp: {} };
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent: "Android" },
    configurable: true,
  });
}

test("new release update offers Update Now with the platform installer asset", async () => {
  setupEnv("fa3241f");
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () =>
      url.includes("/releases/")
        ? {
            tag_name: "v1.9.3",
            html_url: "https://github.com/elskyx/Skyc-Downloader/releases/tag/v1.9.3",
            published_at: "2027-01-02T00:00:00Z",
            body: "Release notes",
            assets: [
              {
                name: "Skyc-v1.9.3.apk",
                browser_download_url:
                  "https://github.com/elskyx/Skyc-Downloader/releases/download/v1.9.3/Skyc-v1.9.3.apk",
              },
            ],
          }
        : {},
  });

  const { checkForAppUpdates } = await import(`../public/js/modules/update.js?case=release`);
  const result = await checkForAppUpdates();
  assert.equal(result.updateAvailable, true);
  assert.equal(result.update.type, "version");
  assert.equal(result.update.downloadLabel, "Update Now");
  assert.equal(
    result.update.downloadUrl,
    "https://github.com/elskyx/Skyc-Downloader/releases/download/v1.9.3/Skyc-v1.9.3.apk",
  );
});

test("repo-commit update keeps Update Now as the primary label", async () => {
  setupEnv("fa3241f");
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => {
      if (url.includes("/releases/")) {
        return {
          tag_name: "v1.8.97",
          html_url: "https://github.com/elskyx/Skyc-Downloader/releases/tag/v1.8.97",
          assets: [
            {
              name: "Skyc-v1.8.97.apk",
              browser_download_url:
                "https://github.com/elskyx/Skyc-Downloader/releases/download/v1.8.97/Skyc-v1.8.97.apk",
            },
          ],
        };
      }
      return {
        sha: "eb20d8c631b3ef66e2237dfa61fadd21d348ce2e",
        html_url: "https://github.com/elskyx/Skyc-Downloader/commit/eb20d8c631b3ef66e2237dfa61fadd21d348ce2e",
        commit: { message: "Merge PR #7", author: { date: "2027-01-01T02:38:57Z" } },
      };
    },
  });

  const { checkForAppUpdates } = await import(`../public/js/modules/update.js?case=commit`);
  const result = await checkForAppUpdates();
  assert.equal(result.updateAvailable, true);
  assert.equal(result.update.type, "commit");
  assert.equal(result.update.downloadLabel, "Update Now");
  assert.equal(
    result.update.downloadUrl,
    "https://github.com/elskyx/Skyc-Downloader/releases/download/v1.8.97/Skyc-v1.8.97.apk",
  );
  assert.equal(
    result.update.releaseUrl,
    "https://github.com/elskyx/Skyc-Downloader/commit/eb20d8c631b3ef66e2237dfa61fadd21d348ce2e",
  );
});

test("android mirror of update.js stays in sync", () => {
  const web = readFileSync(new URL("../public/js/modules/update.js", import.meta.url), "utf8");
  const android = readFileSync(
    new URL("../android/app/src/main/assets/public/js/modules/update.js", import.meta.url),
    "utf8",
  );
  assert.equal(android, web);
});
