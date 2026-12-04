#!/usr/bin/env node
// Checks WCAG contrast for the design tokens in src/app/globals.css, in both colour schemes.
// Text pairs need 4.5:1 (AA body text); UI pairs (borders, icons, focus rings, chart marks) need 3:1.
// Run: node scripts/check-contrast.mjs   (exits 1 if any pair fails)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const css = readFileSync(fileURLToPath(new URL("../src/app/globals.css", import.meta.url)), "utf8");
const theme = css.slice(css.indexOf("@theme"), css.indexOf("\n}", css.indexOf("@theme")));

/** token name -> { light, dark } hex */
const tokens = {};
for (const m of theme.matchAll(/--color-([\w-]+):\s*([^;]+);/g)) {
  const [, name, value] = m;
  const ld = value.match(/^light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i);
  if (ld) tokens[name] = { light: ld[1], dark: ld[2] };
  else if (/^#[0-9a-f]{6}$/i.test(value.trim())) tokens[name] = { light: value.trim(), dark: value.trim() };
}
for (const m of theme.matchAll(/--color-([\w-]+):\s*var\(--color-([\w-]+)\)/g)) tokens[m[1]] = tokens[m[2]];

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const grounds = ["canvas", "surface", "sunken", "raised"];
const pairs = [
  // [foreground, backgrounds, minimum]
  ...["ink", "ink-soft", "muted", "accent", "danger", "warning-ink", "success-ink"].map((fg) => [fg, grounds, 4.5]),
  ["accent", ["accent-soft"], 4.5],
  ["danger", ["danger-soft"], 4.5],
  ["warning-ink", ["warning-soft"], 4.5],
  ["success-ink", ["success-soft"], 4.5],
  ["ink-soft", ["accent-soft", "danger-soft", "warning-soft", "success-soft"], 4.5],
  ["on-accent", ["accent", "accent-hover"], 4.5],
  ["on-danger", ["danger", "danger-hover"], 4.5],
  ["on-highlight", ["highlight"], 4.5],
  ["on-code", ["code"], 4.5],
  // Non-text: input borders, status icons, chart marks, focus ring.
  ["faint", ["surface", "canvas"], 3],
  ["accent", grounds, 3],
  ["success", ["surface", "canvas"], 3],
  ["warning", ["surface"], 1.9], // warning fill is decorative (always paired with text or an icon in -ink)
  ["chart-correct", ["surface"], 3],
  ["chart-incorrect", ["surface"], 3],
];

let failures = 0;
for (const scheme of ["light", "dark"]) {
  console.log(`\n${scheme}`);
  for (const [fg, bgs, min] of pairs) {
    for (const bg of bgs) {
      if (!tokens[fg] || !tokens[bg]) {
        console.log(`  ?  missing token ${!tokens[fg] ? fg : bg}`);
        failures++;
        continue;
      }
      const r = ratio(tokens[fg][scheme], tokens[bg][scheme]);
      const ok = r >= min;
      if (!ok) failures++;
      if (!ok || process.argv.includes("--all")) {
        console.log(`  ${ok ? "ok" : "FAIL"}  ${fg} on ${bg}: ${r.toFixed(2)} (needs ${min})`);
      }
    }
  }
}
console.log(failures ? `\n${failures} pair(s) below the minimum.` : "\nAll pairs pass.");
process.exit(failures ? 1 : 0);
