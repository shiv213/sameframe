import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SUBTITLE_STYLE, loadSubtitleStyle, normalizeSubtitleStyle } from "../src/lib/subtitleStyle.js";

test("subtitle style accepts known values and clamps offsets", () => {
  assert.deepEqual(normalizeSubtitleStyle({
    size: "large",
    color: "yellow",
    background: "box",
    offset: 99,
  }), {
    size: "large",
    color: "yellow",
    background: "box",
    offset: 10,
  });
});

test("subtitle style rejects malformed saved values", () => {
  assert.deepEqual(normalizeSubtitleStyle({
    size: "giant",
    color: "url(javascript:alert(1))",
    background: "custom",
    offset: "not-a-number",
  }), DEFAULT_SUBTITLE_STYLE);

  const storage = { getItem: () => "not json" };
  assert.deepEqual(loadSubtitleStyle(storage), DEFAULT_SUBTITLE_STYLE);
});
