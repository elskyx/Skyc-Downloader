import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDisplayText, needsNoReferrer } from "../public/js/utils/index.js";

test("cleanDisplayText removes leaked &nbsp; entities and normalizes whitespace", () => {
  assert.equal(cleanDisplayText("1080p&nbsp;HD&#160;MP4&#xA0;  Fast"), "1080p HD MP4 Fast");
  assert.equal(cleanDisplayText("  &nbsp;  ", "Standard"), "Standard");
  assert.equal(cleanDisplayText(null, "Creator"), "Creator");
  assert.equal(cleanDisplayText("Normal Title"), "Normal Title");
});

test("needsNoReferrer only matches Pixiv pximg.net hosts", () => {
  assert.equal(needsNoReferrer("https://i.pximg.net/img-original/img/1.jpg"), true);
  assert.equal(needsNoReferrer("https://pximg.net/sample.png"), true);
  assert.equal(needsNoReferrer("https://evilpximg.net/sample.png"), false);
  assert.equal(needsNoReferrer("https://scontent.cdninstagram.com/v/1.jpg"), false);
  assert.equal(needsNoReferrer("not-a-url"), false);
  assert.equal(needsNoReferrer(""), false);
});
