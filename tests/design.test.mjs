import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const tokens = readFileSync(new URL("../apps/web/src/styles/tokens.css", import.meta.url), "utf8");
const palette = Object.fromEntries([...tokens.matchAll(/(--color-[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(m => [m[1], m[2]]));
function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
}
function contrast(a, b) {
  const values = [luminance(palette[a]), luminance(palette[b])].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}
for (const background of ["--color-bg", "--color-surface"]) {
  for (const foreground of ["--color-text", "--color-muted", "--color-accent", "--color-secondary"]) {
    test(foreground + " on " + background + " meets 4.5:1", () => {
      const ratio = contrast(foreground, background);
      assert.ok(ratio >= 4.5, ratio.toFixed(2));
    });
  }
}
test("focus color meets 3:1 on both surfaces", () => {
  for (const background of ["--color-bg", "--color-surface"]) assert.ok(contrast("--color-focus", background) >= 3);
});
test("accent fill text contrast", () => {
  assert.ok(contrast("--color-on-accent", "--color-accent") >= 4.5);
});

for (const background of ["--color-bg", "--color-surface"]) {
  test("lavender text on " + background + " meets 4.5:1", () => assert.ok(contrast("--color-lavender", background) >= 4.5));
  test("control border on " + background + " meets 3:1", () => assert.ok(contrast("--color-border", background) >= 3));
}
test("secondary action fill text contrast", () => assert.ok(contrast("--color-on-secondary", "--color-secondary") >= 4.5));
test("secondary action focus indicator contrasts with surrounding dark surfaces", () => {
  for (const background of ["--color-bg", "--color-surface"]) assert.ok(contrast("--color-focus", background) >= 3);
});
