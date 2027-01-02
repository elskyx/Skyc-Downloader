import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

function makeMockDoc() {
  return {
    body: { appendChild: (el) => el },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({
      className: "",
      style: {},
      textContent: "",
      classList: { contains: () => false, add() {}, remove() {} },
      setAttribute() {},
      remove() {},
      appendChild: (el) => el,
    }),
  };
}

test("authManager hashes PINs, migrates legacy plaintext, and persists lockout", async () => {
  const prevLS = globalThis.localStorage;
  const prevSS = globalThis.sessionStorage;
  const prevDoc = globalThis.document;
  const prevNav = globalThis.navigator;
  const ls = makeStorage();
  const ss = makeStorage();
  globalThis.localStorage = ls;
  globalThis.sessionStorage = ss;
  globalThis.document = makeMockDoc();
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });

  try {
    const mod = await import("../public/js/modules/authManager.js");

    assert.equal(mod.isPinLockEnabled(), false);
    await mod.setStoredPin("1234");
    assert.equal(mod.isPinLockEnabled(), true);
    assert.equal(ls.getItem("skyc_stored_pin"), null);
    assert.match(ls.getItem("skyc_stored_pin_hash"), /^[0-9a-f]{64}$/);
    assert.equal(await mod.checkStoredPin("1234"), true);
    assert.equal(await mod.checkStoredPin("0000"), false);

    // Legacy plaintext migration
    ls.removeItem("skyc_stored_pin_hash");
    ls.setItem("skyc_stored_pin", "4321");
    assert.equal(await mod.checkStoredPin("4321"), true);
    assert.equal(ls.getItem("skyc_stored_pin"), null);
    assert.match(ls.getItem("skyc_stored_pin_hash"), /^[0-9a-f]{64}$/);

    // 5 wrong attempts trigger persistent 30s lockout
    for (let i = 0; i < 5; i++) {
      mod.handlePinKeyPress("9");
      mod.handlePinKeyPress("9");
      mod.handlePinKeyPress("9");
      mod.handlePinKeyPress("9");
      await new Promise((r) => setTimeout(r, 120));
    }
    const lockoutUntil = Number(ls.getItem("skyc_pin_lockout_until") || "0");
    assert.ok(lockoutUntil > Date.now(), "expected lockout timestamp in the future");

    // Disable clears hash and lockout
    await mod.setStoredPin("");
    assert.equal(mod.isPinLockEnabled(), false);
    assert.equal(ls.getItem("skyc_pin_lockout_until"), null);
  } finally {
    globalThis.localStorage = prevLS;
    globalThis.sessionStorage = prevSS;
    globalThis.document = prevDoc;
    if (prevNav === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, "navigator", { value: prevNav, configurable: true });
  }
});

test("android mirror of authManager.js stays in sync", () => {
  const web = readFileSync(new URL("../public/js/modules/authManager.js", import.meta.url), "utf8");
  const android = readFileSync(
    new URL("../android/app/src/main/assets/public/js/modules/authManager.js", import.meta.url),
    "utf8",
  );
  assert.equal(android, web);
});
