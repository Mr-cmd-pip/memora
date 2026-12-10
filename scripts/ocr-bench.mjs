// Before/after benchmark of the scan pipeline (no AI): node scripts/ocr-bench.mjs [--only name]
// BEFORE = crop + enhance + one default Tesseract pass (the earlier behaviour).
// AFTER  = crop + enhance + layout layers + block mode (column mode retry) + rule-based cleanup.
// Degraded cases are synthetic changes to the same photos, so they test robustness, not new handwriting.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createWorker } from "tesseract.js";
import eng from "@tesseract.js-data/eng";
import { detectDocument, renderPage, DEFAULT_ENHANCE } from "../src/lib/scan/image-ops.ts";
import { analyzeLayout, layerRaster } from "../src/lib/scan/layout.ts";
import { cleanLines, makeDictionary } from "../src/lib/scan/cleanup.ts";

const sharp = createRequire(import.meta.url)("sharp");
const dict = makeDictionary(JSON.parse(readFileSync(new URL("../src/lib/scan/words-en.json", import.meta.url))), ["behaviour", "infrastructure", "livelihood", "emissions"]);
const fx = (f) => new URL(`../tests/fixtures/${f}`, import.meta.url).pathname;

export const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
function lev(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** CER and WER (in order), plus order-insensitive word recall/precision, so reading order doesn't hide recognition. */
export function score(hyp, ref) {
  const h = norm(hyp), r = norm(ref);
  const hw = h.split(" ").filter(Boolean), rw = r.split(" ").filter(Boolean);
  const bag = new Map();
  for (const w of rw) bag.set(w, (bag.get(w) ?? 0) + 1);
  let hit = 0;
  for (const w of hw) if ((bag.get(w) ?? 0) > 0) { hit++; bag.set(w, bag.get(w) - 1); }
  return { cer: lev(h, r) / r.length, wer: lev(hw, rw) / rw.length, recall: hit / rw.length, precision: hw.length ? hit / hw.length : 0 };
}

const raster = async (buf) => {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
};
const png = (r) => sharp(Buffer.from(r.data), { raw: { width: r.width, height: r.height, channels: 4 } }).png().toBuffer();

/** Degradations applied to a source image buffer. */
const degrade = {
  rotated: (b) => sharp(b).rotate(4, { background: "#ffffff" }).toBuffer(),
  blurred: (b) => sharp(b).blur(2.2).toBuffer(),
  lowlight: (b) => sharp(b).linear(0.45, 0).toBuffer(),
  shadow: async (b) => {
    const { width: w, height: h } = await sharp(b).metadata();
    const grad = Buffer.from(`<svg width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
    return sharp(b).composite([{ input: grad }]).toBuffer();
  },
  ruled: async (b) => {
    const { width: w, height: h } = await sharp(b).metadata();
    let lines = "";
    // Ruling at the text pitch, sitting just under each line like a real notebook.
    for (let y = 102; y < h; y += 70) lines += `<line x1="0" y1="${y}" x2="${w}" y2="${y + 2}" stroke="#7a8fd6" stroke-width="2"/>`;
    return sharp(b).composite([{ input: Buffer.from(`<svg width="${w}" height="${h}">${lines}</svg>`) }]).toBuffer();
  },
};

const cases = [
  { name: "handwritten notes", img: fx("scan/sociology.jpg"), ref: fx("scan/sociology.ref.txt") },
  ...["rotated", "blurred", "lowlight", "shadow"].map((d) => ({ name: `handwritten, ${d}`, img: fx("scan/sociology.jpg"), ref: fx("scan/sociology.ref.txt"), d })),
  { name: "printed page", img: fx("ocr.png"), ref: fx("scan/printed.ref.txt") },
  ...["rotated", "blurred", "lowlight", "shadow", "ruled"].map((d) => ({ name: `printed, ${d}`, img: fx("ocr.png"), ref: fx("scan/printed.ref.txt"), d })),
];

const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const worker = await createWorker("eng", 1, { langPath: eng.langPath, gzip: eng.gzip, cacheMethod: "none" });
const read = async (buf, psm) => {
  await worker.setParameters({ tessedit_pageseg_mode: psm });
  const { data } = await worker.recognize(buf, {}, { text: true, blocks: true });
  const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.words.map((w) => ({ text: w.text.trim(), conf: w.confidence })).filter((w) => w.text))));
  return { text: data.text, conf: data.confidence, lines: lines.filter((l) => l.length) };
};
const quality = (r) => r.conf * Math.sqrt(r.lines.reduce((n, l) => n + l.length, 0));

const rows = [];
for (const c of cases) {
  if (only && !c.name.includes(only)) continue;
  let src = readFileSync(c.img);
  if (c.d) src = await degrade[c.d](src);
  const ref = readFileSync(c.ref, "utf8");
  const page = await raster(src);
  // Both paths share the app's own crop + enhance.
  const t0 = Date.now();
  const flat = renderPage(page, detectDocument(page).quad, DEFAULT_ENHANCE, 2000).raster;
  const flatPng = await png(flat);
  const tRender = Date.now() - t0;
  const t1 = Date.now();
  const before = await read(flatPng, "3");
  const msBefore = tRender + Date.now() - t1;

  const t2 = Date.now();
  const layout = analyzeLayout(flat);
  const main = layerRaster(flat, layout, "main");
  const side = layerRaster(flat, layout, "side");
  const parts = [];
  for (const layer of side && main ? [main, side] : [flat]) {
    const buf = await png(layer);
    let r = await read(buf, "6");
    if (r.conf < 45) { const again = await read(buf, "4"); if (quality(again) > quality(r)) r = again; }
    parts.push(cleanLines(r.lines, { dict }).text);
  }
  const after = parts.join("\n\n");
  rows.push({ name: c.name, before: score(before.text, ref), after: score(after, ref), msBefore, msAfter: tRender + Date.now() - t2 });
  if (!only || only === "handwritten notes") console.log(`\n=== ${c.name} (after) ===\n${after.slice(0, 700)}`);
}
await worker.terminate();

const f = (x) => (x * 100).toFixed(0).padStart(3) + "%";
console.log("\ncase".padEnd(28), "CER before→after".padEnd(18), "WER before→after".padEnd(18), "word recall".padEnd(16), "precision".padEnd(14), "ms b/a");
for (const r of rows)
  console.log(r.name.padEnd(27), `${f(r.before.cer)} → ${f(r.after.cer)}`.padEnd(18), `${f(r.before.wer)} → ${f(r.after.wer)}`.padEnd(18), `${f(r.before.recall)} → ${f(r.after.recall)}`.padEnd(16), `${f(r.before.precision)} → ${f(r.after.precision)}`.padEnd(14), `${r.msBefore}/${r.msAfter}`);
