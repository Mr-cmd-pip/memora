import type { Raster } from "./image-ops";

/** Page layout from plain geometry: no model, no network. Works on the straightened, enhanced page. */

export type Box = { x: number; y: number; w: number; h: number };
export type Region = Box & {
  /** "side" is a narrow block at the right margin; everything else is "main". */
  kind: "main" | "side";
  /** Text lines inside the region, top to bottom. */
  lines: Box[];
};
export type Layout = {
  /** Reading order: columns left to right, blocks top to bottom. */
  regions: Region[];
  /** Median height of a handwritten character, in pixels. */
  glyph: number;
  /** Long ruled lines found (and removed from `ink`). */
  ruled: number;
  /** Connectors, frames and underlines too long to be text. */
  connectors: Box[];
  /** 1 where there is pen ink, with ruling and connectors removed. */
  ink: Uint8Array;
  width: number;
  height: number;
};

/* ---------- ink mask ---------- */

/** Local threshold (Sauvola), so a shadow or a pale pen doesn't turn paper into ink. Returns 1 for ink. */
export function sauvola(img: Raster, k = 0.25): Uint8Array {
  const { data, width: w, height: h } = img;
  const g = new Float32Array(w * h);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = 0.299 * data[p]! + 0.587 * data[p + 1]! + 0.114 * data[p + 2]!;
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  const sq = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let rs = 0;
    let rq = 0;
    for (let x = 0; x < w; x++) {
      const v = g[y * w + x]!;
      rs += v;
      rq += v * v;
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1]! + rs;
      sq[(y + 1) * W + x + 1] = sq[y * W + x + 1]! + rq;
    }
  }
  const r = Math.max(10, Math.round(Math.min(w, h) / 40));
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const n = (x1 - x0) * (y1 - y0);
      const s = sum[y1 * W + x1]! - sum[y0 * W + x1]! - sum[y1 * W + x0]! + sum[y0 * W + x0]!;
      const q = sq[y1 * W + x1]! - sq[y0 * W + x1]! - sq[y1 * W + x0]! + sq[y0 * W + x0]!;
      const mean = s / n;
      const sd = Math.sqrt(Math.max(0, q / n - mean * mean));
      const v = g[y * w + x]!;
      // The contrast floor keeps flat paper, however noisy, from becoming ink.
      out[y * w + x] = v < mean * (1 + k * (sd / 128 - 1)) && mean - v > 22 ? 1 : 0;
    }
  }
  return out;
}

/**
 * Erase ruled notebook lines from an ink mask. Ruling is found like a Hough transform restricted to small
 * tilts: for each candidate angle, count ink per slanted row; the angle with the sharpest peaks wins, and
 * peaked rows are lines. A line pixel is removed only if there is no ink just above or below it, so pen
 * strokes crossing the line, descenders and underlines under headings survive. Returns lines found.
 * shortcut: one global tilt, so strongly curled pages keep some ruling; upgrade to per-band tilt if needed.
 */
export function removeRuling(ink: Uint8Array, w: number, h: number): number {
  const pad = Math.ceil(w * 0.05) + 2;
  const rows = h + 2 * pad;
  const count = (t: number) => {
    const hist = new Int32Array(rows);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink[y * w + x]) hist[Math.round(y - x * t) + pad]!++;
    return hist;
  };
  let best = { t: 0, score: -1, hist: new Int32Array(0) };
  for (let a = -2.5; a <= 2.5; a += 0.25) {
    const t = Math.tan((a * Math.PI) / 180);
    const hist = count(t);
    let score = 0;
    for (let i = 0; i < rows; i++) score += hist[i]! * hist[i]!;
    if (score > best.score) best = { t, score, hist };
  }
  const { t, hist } = best;
  const peaks: number[] = [];
  for (let i = 8; i < rows - 8; i++) {
    const v = hist[i]!;
    if (v < w * 0.3 || v < hist[i - 1]! || v <= hist[i + 1]!) continue;
    const around = (hist[i - 5]! + hist[i - 6]! + hist[i - 7]! + hist[i + 5]! + hist[i + 6]! + hist[i + 7]!) / 6;
    if (v >= 2 * around && v >= 2 * Math.max(hist[i - 3]!, hist[i + 3]!) * 0.5) peaks.push(i);
  }
  // A rule is a thin vertical run of ink; a stroke that joins a letter makes the run longer, so it stays.
  const MAX_RULE = 4;
  for (const pk of peaks) {
    for (let x = 0; x < w; x++) {
      const yc = Math.round(pk - pad + x * t);
      for (let dy = -1; dy <= 1; dy++) {
        const y = yc + dy;
        if (y < 0 || y >= h || !ink[y * w + x]) continue;
        let top = y;
        let bot = y;
        while (top > 0 && ink[(top - 1) * w + x] && y - top < 8) top--;
        while (bot < h - 1 && ink[(bot + 1) * w + x] && bot - y < 8) bot++;
        if (bot - top + 1 <= MAX_RULE) for (let k = top; k <= bot; k++) ink[k * w + x] = 0;
        break;
      }
    }
  }
  return peaks.length;
}

/* ---------- components ---------- */

type Comp = Box & { area: number };

function components(ink: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  const out: Comp[] = [];
  const stack: number[] = [];
  const labels = new Int32Array(w * h).fill(-1);
  for (let s = 0; s < ink.length; s++) {
    if (!ink[s] || seen[s]) continue;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    let area = 0;
    const id = out.length;
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      const px = p % w;
      const py = (p / w) | 0;
      labels[p] = id;
      area++;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx;
          if (nx < 0 || nx >= w) continue;
          const n = ny * w + nx;
          if (ink[n] && !seen[n]) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area });
  }
  return { comps: out, labels };
}

const median = (a: number[]) => (a.length ? [...a].sort((p, q) => p - q)[a.length >> 1]! : 0);

/* ---------- lines and regions ---------- */

const overlapY = (a: Box, b: Box) => Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Trace text lines: each glyph joins the line it overlaps vertically and sits right after. */
function traceLines(comps: Comp[], glyph: number): Box[] {
  const gapMax = glyph * 2.4;
  const lines: { box: Box; tail: Box }[] = [];
  for (const c of [...comps].sort((a, b) => a.x - b.x)) {
    let hit = -1;
    let bestOv = 0;
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i]!;
      if (c.x - (L.tail.x + L.tail.w) > gapMax) continue;
      const ov = overlapY(c, L.tail);
      if (ov >= 0.45 * Math.min(c.h, L.tail.h) && ov > bestOv) {
        bestOv = ov;
        hit = i;
      }
    }
    if (hit < 0) lines.push({ box: { x: c.x, y: c.y, w: c.w, h: c.h }, tail: c });
    else {
      const L = lines[hit]!;
      L.box = union(L.box, c);
      // Track the recent glyph, not the whole line, so a sloping line stays together.
      L.tail = c;
    }
  }
  return lines.map((l) => l.box).filter((b) => b.w >= glyph * 1.2).sort((a, b) => a.y - b.y || a.x - b.x);
}

const bound = (bs: Box[]) => bs.reduce((u, b) => union(u, b));

/** Widest empty stretch along one axis, if it is at least `min` wide. Returns the cut position. */
function widestGap(bs: Box[], axis: "x" | "y", min: number): number | null {
  const lo = (b: Box) => (axis === "x" ? b.x : b.y);
  const hi = (b: Box) => (axis === "x" ? b.x + b.w : b.y + b.h);
  const sorted = [...bs].sort((a, b) => lo(a) - lo(b));
  let reach = hi(sorted[0]!);
  let best = 0;
  let at: number | null = null;
  for (const b of sorted.slice(1)) {
    if (lo(b) - reach > Math.max(best, min - 1)) {
      best = lo(b) - reach;
      at = (lo(b) + reach) / 2;
    }
    reach = Math.max(reach, hi(b));
  }
  return at;
}

/** Recursive XY-cut: split at the widest column gap, else the widest paragraph gap, else stop. */
function xyCut(bs: Box[], glyph: number, depth = 0): Box[][] {
  if (bs.length < 2 || depth > 12) return [bs];
  const cx = widestGap(bs, "x", glyph * 2.2);
  if (cx !== null) {
    const left = bs.filter((b) => b.x + b.w / 2 < cx);
    const right = bs.filter((b) => b.x + b.w / 2 >= cx);
    if (left.length && right.length) return [...xyCut(left, glyph, depth + 1), ...xyCut(right, glyph, depth + 1)];
  }
  const cy = widestGap(bs, "y", glyph * 1.6);
  if (cy !== null) {
    const top = bs.filter((b) => b.y + b.h / 2 < cy);
    const bottom = bs.filter((b) => b.y + b.h / 2 >= cy);
    if (top.length && bottom.length) return [...xyCut(top, glyph, depth + 1), ...xyCut(bottom, glyph, depth + 1)];
  }
  return [bs];
}

/**
 * Find the ordered text regions of a page. Never throws on a blank page: it returns no regions, and the
 * caller falls back to reading the whole image.
 */
export function analyzeLayout(img: Raster, opts: { unrule?: boolean } = {}): Layout {
  const { width: w, height: h } = img;
  const ink = sauvola(img);
  const ruled = opts.unrule === false ? 0 : removeRuling(ink, w, h);
  const { comps, labels } = components(ink, w, h);
  const sizes = comps.filter((c) => c.h >= 6 && c.h <= 90 && c.area >= 8).map((c) => c.h);
  const glyph = Math.max(8, median(sizes));
  const connectors: Box[] = [];
  const keep = new Set<Comp>();
  for (const c of comps) {
    const fill = c.area / (c.w * c.h);
    const long = Math.max(c.w, c.h) > glyph * 14;
    // Frames, arrows and snaking connector curves: long and mostly empty box. Underlines: long and thin.
    if (long && (fill < 0.14 || Math.min(c.w, c.h) < glyph * 0.35)) {
      connectors.push({ x: c.x, y: c.y, w: c.w, h: c.h });
      continue;
    }
    if (c.area < 6 || (c.w < 3 && c.h < 3)) continue;
    if (c.h > glyph * 6 && c.w > glyph * 6) continue; // a blob, not writing
    keep.add(c);
  }
  // Erase what was dropped from the clean page too, so OCR never sees it.
  for (let i = 0; i < labels.length; i++) {
    const id = labels[i]!;
    if (id >= 0 && !keep.has(comps[id]!)) ink[i] = 0;
  }
  const lines = traceLines([...keep], glyph);
  // Side notes: segments that begin in the right margin. A segment that continues a main line (same row, close
  // to where that line ends) is part of it: shadows and faint ink can split one line into pieces.
  const margin = (b: Box) => b.x > w * 0.58 || (b.x + b.w / 2 > w * 0.74 && b.w < w * 0.35);
  const mainLines: Box[] = [];
  const sideLines: Box[] = [];
  for (const b of lines) {
    const continues = mainLines.some((m) => overlapY(b, m) >= 0.5 * Math.min(b.h, m.h) && b.x - (m.x + m.w) < glyph * 6 && b.x >= m.x);
    (margin(b) && !continues ? sideLines : mainLines).push(b);
  }
  const toRegions = (ls: Box[], kind: Region["kind"]) =>
    xyCut(ls, glyph)
      .filter((g) => g.length)
      .map((g) => ({ ...bound(g), kind, lines: g }));
  const regions: Region[] = [...toRegions(mainLines, "main"), ...toRegions(sideLines, "side")];
  return { regions, glyph, ruled, connectors, ink, width: w, height: h };
}

/**
 * The page with everything outside `kind` regions painted paper-white, so one recognition pass reads only
 * that layer. Returns null when the page has no such region. Pixels are copied, not binarised: the
 * recogniser reads grayscale handwriting better than thresholded ink.
 */
export function layerRaster(img: Raster, layout: Layout, kind: Region["kind"]): Raster | null {
  const boxes = layout.regions.filter((r) => r.kind === kind).flatMap((r) => r.lines);
  if (!boxes.length) return null;
  const { width: w, height: h } = img;
  const pad = Math.ceil(layout.glyph * 0.3);
  const out = new Uint8ClampedArray(img.data.length).fill(255);
  for (const b of boxes) {
    const x0 = Math.max(0, b.x - pad);
    const x1 = Math.min(w, b.x + b.w + pad);
    for (let y = Math.max(0, b.y - pad); y < Math.min(h, b.y + b.h + pad); y++) {
      const o = (y * w + x0) * 4;
      out.set(img.data.subarray(o, o + (x1 - x0) * 4), o);
    }
  }
  return { data: out, width: w, height: h };
}
