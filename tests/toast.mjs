import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function makeMockDom() {
  const children = [];
  const container = {
    id: "toastContainer",
    className: "toast-container",
    appendChild(el) {
      el.parentNode = container;
      children.push(el);
      return el;
    },
    get children() {
      return children;
    },
  };
  const body = {
    appendChild(el) {
      return el;
    },
  };
  return {
    children,
    document: {
      body,
      getElementById(id) {
        return id === "toastContainer" ? container : null;
      },
      // Returns a static snapshot like the real DOM's querySelectorAll NodeList.
      querySelectorAll(sel) {
        if (sel === "#toastContainer .toast-message") {
          return children.slice();
        }
        return [];
      },
      createElement() {
        const classes = new Set();
        const el = {
          className: "",
          style: {},
          textContent: "",
          attrs: {},
          parentNode: null,
          classList: {
            contains(name) {
              return el.className.split(/\s+/).includes(name) || classes.has(name);
            },
          },
          setAttribute(k, v) {
            el.attrs[k] = v;
          },
          remove() {
            const idx = children.indexOf(el);
            if (idx !== -1) children.splice(idx, 1);
            el.parentNode = null;
          },
        };
        return el;
      },
    },
  };
}

test("showToast caps at 3 toasts without hanging on a static NodeList", async () => {
  const prevDoc = globalThis.document;
  const prevNav = globalThis.navigator;
  const { document, children } = makeMockDom();
  globalThis.document = document;
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  try {
    const { showToast } = await import("../public/js/utils/index.js");
    showToast("Toast 1", "danger");
    showToast("Toast 2", "danger");
    showToast("Toast 3", "danger");
    showToast("Toast 4", "danger");
    showToast("Toast 5", "danger");
    assert.deepEqual(
      children.map((el) => el.textContent),
      ["Toast 3", "Toast 4", "Toast 5"],
    );

    // Identical toast dedupes instead of stacking and restarts its timer.
    const prevTimer = children[2]._dismissTimer;
    showToast("Toast 5", "danger");
    assert.deepEqual(
      children.map((el) => el.textContent),
      ["Toast 3", "Toast 4", "Toast 5"],
    );
    assert.notEqual(children[2]._dismissTimer, prevTimer);
    for (const el of children) clearTimeout(el._dismissTimer);
  } finally {
    globalThis.document = prevDoc;
    if (prevNav === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, "navigator", { value: prevNav, configurable: true });
  }
});

test("android mirror of utils/index.js stays in sync", () => {
  const web = readFileSync(new URL("../public/js/utils/index.js", import.meta.url), "utf8");
  const android = readFileSync(
    new URL("../android/app/src/main/assets/public/js/utils/index.js", import.meta.url),
    "utf8",
  );
  assert.equal(android, web);
});
