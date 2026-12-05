/*
 * Document-scanner image processing: finding the page, straightening it, evening out the lighting and
 * checking sharpness. Pure functions on raw RGBA pixels (no DOM), so the same code runs in a Web Worker,
 * on the main thread as a fallback, and in unit tests.
 */

export type Raster = { data: Uint8ClampedArray; width: number; height: number };
/** A point as a fraction of the image (0–1 on both axes). */
export type Pt = { x: number; y: number };
/** Page corners, in order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Pt, Pt, Pt, Pt];

export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export const FILTERS = ["document", "original", "grayscale", "bw"] as const;
export type Filter = (typeof FILTERS)[number];
export const FILTER_LABELS: Record<Filter, string> = { document: "Document", original: "Original", grayscale: "Grayscale", bw: "B&W" };

export type Enhance = {
  filter: Filter;
  /** −100 … 100 */
  brightness: number;
  /** −50 … 100 */
  contrast: number;
  /** Even out shadows and uneven light before applying the filter. */
  shadows: boolean;
};
export const DEFAULT_ENHANCE: Enhance = { filter: "document", brightness: 0, contrast: 0, shadows: true };

/* ---------- geometry ---------- */

const dist = (a: Pt, b: Pt, w = 1, h = 1) => Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);

export function quadArea(q: Quad) {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % 4]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

/** True when the four corners form a convex quadrilateral that isn't tiny. */
export function isValidQuad(q: Quad, minArea = 0.02) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % 4]!;
    const c = q[(i + 2) % 4]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return quadArea(q) >= minArea;
}

/** Put four points into top-left, top-right, bottom-right, bottom-left order. */
export function orderQuad(pts: Pt[]): Quad {
  const by = (f: (p: Pt) => number, max: boolean) => pts.reduce((best, p) => (max ? f(p) > f(best) : f(p) < f(best)) ? p : best);
  return [by((p) => p.x + p.y, false), by((p) => p.x - p.y, true), by((p) => p.x + p.y, true), by((p) => p.x - p.y, false)];
}

/** The corners after turning the picture a quarter turn clockwise, `turns` times. */
export function rotateQuad(q: Quad, turns: number): Quad {
  let pts: Pt[] = [...q];
  for (let t = 0; t < ((turns % 4) + 4) % 4; t++) pts = pts.map((p) => ({ x: 1 - p.y, y: p.x }));
  return orderQuad(pts);
}

/** Pixel size of the straightened page: the quad's average edge lengths, scaled to fit `maxEdge`. */
export function warpSize(q: Quad, srcW: number, srcH: number, maxEdge: number) {
  const w = (dist(q[0], q[1], srcW, srcH) + dist(q[3], q[2], srcW, srcH)) / 2;
  const h = (dist(q[0], q[3], srcW, srcH) + dist(q[1], q[2], srcW, srcH)) / 2;
  const k = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(8, Math.round(w * k)), height: Math.max(8, Math.round(h * k)) };
}

/** Solve for the projective transform taking the unit square to the four points (pixels). */
export function squareToQuad(p: Pt[]): number[] {
  const unit = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ] as const;
  // 8 equations, 8 unknowns: a b c d e f g h
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = unit[i]!;
    const { x, y } = p[i]!;
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x, x]);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y, y]);
  }
  for (let col = 0; col < 8; col++) {
    let piv = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[piv]![col]!)) piv = r;
    [A[col], A[piv]] = [A[piv]!, A[col]!];
    const d = A[col]![col]!;
    if (Math.abs(d) < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0];
    for (let c = col; c < 9; c++) A[col]![c]! /= d;
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = A[r]![col]!;
      if (!f) continue;
      for (let c = col; c < 9; c++) A[r]![c]! -= f * A[col]![c]!;
    }
  }
  return A.map((row) => row[8]!);
}

/** Where a point of the unit square lands under the transform from squareToQuad. */
export function applyHomography(H: number[], u: number, v: number): Pt {
  const [a, b, c, d, e, f, g, h] = H as [number, number, number, number, number, number, number, number];
  const den = g * u + h * v + 1;
  return { x: (a * u + b * v + c) / den, y: (d * u + e * v + f) / den };
}

/** Cut the page out of the photo and straighten it (perspective correction), with smooth resampling. */
export function warp(src: Raster, quad: Quad, outW: number, outH: number): Raster {
  const P = quad.map((p) => ({ x: p.x * src.width, y: p.y * src.height }));
  const [a, b, c, d, e, f, g, h] = squareToQuad(P) as [number, number, number, number, number, number, number, number];
  const out = new Uint8ClampedArray(outW * outH * 4);
  const { data, width: sw, height: sh } = src;
  const maxX = sw - 1;
  const maxY = sh - 1;
  let o = 0;
  for (let j = 0; j < outH; j++) {
    const v = (j + 0.5) / outH;
    for (let i = 0; i < outW; i++) {
      const u = (i + 0.5) / outW;
      const den = g * u + h * v + 1;
      let sx = (a * u + b * v + c) / den - 0.5;
      let sy = (d * u + e * v + f) / den - 0.5;
      sx = sx < 0 ? 0 : sx > maxX ? maxX : sx;
      sy = sy < 0 ? 0 : sy > maxY ? maxY : sy;
      const x0 = sx | 0;
      const y0 = sy | 0;
      const x1 = x0 < maxX ? x0 + 1 : x0;
      const y1 = y0 < maxY ? y0 + 1 : y0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      out[o++] = data[i00]! * w00 + data[i10]! * w10 + data[i01]! * w01 + data[i11]! * w11;
      out[o++] = data[i00 + 1]! * w00 + data[i10 + 1]! * w10 + data[i01 + 1]! * w01 + data[i11 + 1]! * w11;
      out[o++] = data[i00 + 2]! * w00 + data[i10 + 2]! * w10 + data[i01 + 2]! * w01 + data[i11 + 2]! * w11;
      out[o++] = 255;
    }
  }
  return { data: out, width: outW, height: outH };
}

/** Turn the picture clockwise by quarter turns. */
export function rotateRaster(src: Raster, turns: number): Raster {
  const t = ((turns % 4) + 4) % 4;
  if (t === 0) return src;
  const { width: w, height: h } = src;
  const ow = t === 2 ? w : h;
  const oh = t === 2 ? h : w;
  const out = new Uint8ClampedArray(ow * oh * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = t === 1 ? h - 1 - y : t === 2 ? w - 1 - x : y;
      const ny = t === 1 ? x : t === 2 ? h - 1 - y : w - 1 - x;
      const s = (y * w + x) * 4;
      const d = (ny * ow + nx) * 4;
      out[d] = src.data[s]!;
      out[d + 1] = src.data[s + 1]!;
      out[d + 2] = src.data[s + 2]!;
      out[d + 3] = 255;
    }
  }
  return { data: out, width: ow, height: oh };
}

/* ---------- grayscale helpers ---------- */

/** Area-averaged grayscale copy no larger than `maxEdge` on its long side. */
function grayShrink(img: Raster, maxEdge: number) {
  const k = Math.max(1, Math.max(img.width, img.height) / maxEdge);
  const w = Math.max(1, Math.floor(img.width / k));
  const h = Math.max(1, Math.floor(img.height / k));
  const g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * k);
    const y1 = Math.max(y0 + 1, Math.min(img.height, Math.floor((y + 1) * k)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * k);
      const x1 = Math.max(x0 + 1, Math.min(img.width, Math.floor((x + 1) * k)));
      let s = 0;
      let n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * img.width + xx) * 4;
          s += 0.299 * img.data[i]! + 0.587 * img.data[i + 1]! + 0.114 * img.data[i + 2]!;
          n++;
        }
      }
      g[y * w + x] = s / n;
    }
  }
  return { g, w, h };
}

/** Box blur with edge clamping, done as two running-sum passes. */
function boxBlur(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))]!;
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / n;
      s += src[y * w + Math.min(w - 1, x + r + 1)]! - src[y * w + Math.max(0, x - r)]!;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]!;
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x]! - tmp[Math.max(0, y - r) * w + x]!;
    }
  }
  return out;
}

function otsu(g: Float32Array) {
  const hist = new Float64Array(256);
  for (const v of g) hist[Math.min(255, Math.max(0, Math.round(v)))]!++;
  const total = g.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let wB = 0;
  let sumB = 0;
  let best = 0;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]!;
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t]!;
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

/* ---------- finding the page ---------- */

/**
 * A best guess at where the page is: the largest bright area (paper or whiteboard against a darker
 * background), reduced to its four corners. When nothing convincing stands out, the whole frame is
 * returned with `found: false`, and the student drags the corners instead.
 */
export function detectDocument(img: Raster): { quad: Quad; found: boolean } {
  const none = { quad: FULL_QUAD, found: false };
  const { g, w, h } = grayShrink(img, 240);
  if (w < 16 || h < 16) return none;
  const smooth = boxBlur(g, w, h, 2);
  const t = otsu(smooth);
  const bin = new Uint8Array(w * h);
  let bright = 0;
  for (let i = 0; i < bin.length; i++) {
    if (smooth[i]! > t) {
      bin[i] = 1;
      bright++;
    }
  }
  const share = bright / bin.length;
  if (share > 0.93 || share < 0.08) return none;

  // Largest connected bright region (4-connected flood fill).
  const label = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let bestId = 0;
  let bestSize = 0;
  let id = 0;
  for (let s = 0; s < bin.length; s++) {
    if (!bin[s] || label[s]) continue;
    id++;
    let size = 0;
    let top = 0;
    stack[top++] = s;
    label[s] = id;
    while (top) {
      const p = stack[--top]!;
      size++;
      const x = p % w;
      const next: number[] = [];
      if (x > 0) next.push(p - 1);
      if (x < w - 1) next.push(p + 1);
      if (p >= w) next.push(p - w);
      if (p < w * (h - 1)) next.push(p + w);
      for (const q of next) {
        if (bin[q] && !label[q]) {
          label[q] = id;
          stack[top++] = q;
        }
      }
    }
    if (size > bestSize) {
      bestSize = size;
      bestId = id;
    }
  }
  if (bestSize / (w * h) < 0.12) return none;

  // Extreme points of the region: leftmost and rightmost pixel of every row.
  const pts: Pt[] = [];
  for (let y = 0; y < h; y++) {
    let lo = -1;
    let hi = -1;
    for (let x = 0; x < w; x++) {
      if (label[y * w + x] === bestId) {
        if (lo < 0) lo = x;
        hi = x;
      }
    }
    if (lo >= 0) pts.push({ x: lo, y }, { x: hi + 1, y: y + 1 });
  }
  const quadPx = orderQuad(pts);
  const quad = quadPx.map((p) => ({ x: Math.min(1, Math.max(0, p.x / w)), y: Math.min(1, Math.max(0, p.y / h)) })) as Quad;
  const area = quadArea(quad);
  // The four corners must describe the region well (a ragged or L-shaped region has no clean corners).
  if (!isValidQuad(quad, 0.12) || bestSize / (area * w * h) < 0.7 || area > 0.995) return none;
  return { quad, found: true };
}

/* ---------- quality ---------- */

/** Edge sharpness: variance of the Laplacian on a normalised copy. Higher is sharper. */
export function sharpness(img: Raster): number {
  const { g, w, h } = grayShrink(img, 640);
  if (w < 3 || h < 3) return 0;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * g[i]! - g[i - 1]! - g[i + 1]! - g[i - w]! - g[i + w]!;
      sum += l;
      sumSq += l * l;
      n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/**
 * Below this, text edges are soft enough that recognition suffers. Sharp printed text scores in the
 * thousands on the 640px copy; heavily defocused text falls under 100. A warning only: it never blocks.
 */
export const BLURRY_BELOW = 100;

/** Share of pixels that are very dark or very bright, as a warning for bad exposure. */
export function exposure(img: Raster): { dark: number; bright: number } {
  const { g } = grayShrink(img, 200);
  let dark = 0;
  let bright = 0;
  for (const v of g) {
    if (v < 35) dark++;
    else if (v > 245) bright++;
  }
  return { dark: dark / g.length, bright: bright / g.length };
}

/* ---------- enhancement ---------- */

/** Estimate the lighting across the page (paper brightness), ignoring dark text, as a low-resolution map. */
function lightingMap(g: Float32Array, w: number, h: number) {
  const f = Math.max(2, Math.round(Math.max(w, h) / 160));
  const cw = Math.ceil(w / f);
  const ch = Math.ceil(h / f);
  // Brightest part of each cell: text and pen strokes are darker than the paper around them.
  const cells = new Float32Array(cw * ch);
  for (let cy = 0; cy < ch; cy++) {
    for (let cx = 0; cx < cw; cx++) {
      let m = 0;
      for (let y = cy * f; y < Math.min(h, (cy + 1) * f); y++) {
        for (let x = cx * f; x < Math.min(w, (cx + 1) * f); x++) {
          const v = g[y * w + x]!;
          if (v > m) m = v;
        }
      }
      cells[cy * cw + cx] = m;
    }
  }
  return { map: boxBlur(boxBlur(cells, cw, ch, 2), cw, ch, 2), cw, ch, f };
}

/** Shadow reduction and filters, applied in place. */
export function enhance(img: Raster, o: Enhance): Raster {
  const { data, width: w, height: h } = img;
  const needGray = o.shadows || o.filter === "bw";
  let light: ReturnType<typeof lightingMap> | null = null;
  if (needGray) {
    const g = new Float32Array(w * h);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = 0.299 * data[p]! + 0.587 * data[p + 1]! + 0.114 * data[p + 2]!;
    light = lightingMap(g, w, h);
  }
  const contrast = 1 + Math.max(-50, Math.min(100, o.contrast)) / 100;
  const add = Math.max(-100, Math.min(100, o.brightness)) * 1.28;
  const lut = new Uint8ClampedArray(256);
  // The document filter adds a little contrast so pale pencil and faded print stay readable.
  const base = o.filter === "document" ? 1.12 : 1;
  for (let v = 0; v < 256; v++) lut[v] = (v - 128) * contrast * base + 128 + add;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      let r = data[p]!;
      let g = data[p + 1]!;
      let b = data[p + 2]!;
      if (light) {
        // Bilinear lookup of the paper brightness at this pixel.
        const fx = Math.min(light.cw - 1, Math.max(0, x / light.f - 0.5));
        const fy = Math.min(light.ch - 1, Math.max(0, y / light.f - 0.5));
        const x0 = fx | 0;
        const y0 = fy | 0;
        const x1 = Math.min(light.cw - 1, x0 + 1);
        const y1 = Math.min(light.ch - 1, y0 + 1);
        const tx = fx - x0;
        const ty = fy - y0;
        const bg =
          light.map[y0 * light.cw + x0]! * (1 - tx) * (1 - ty) +
          light.map[y0 * light.cw + x1]! * tx * (1 - ty) +
          light.map[y1 * light.cw + x0]! * (1 - tx) * ty +
          light.map[y1 * light.cw + x1]! * tx * ty;
        if (o.shadows && bg > 20) {
          const k = 250 / bg;
          r *= k;
          g *= k;
          b *= k;
        }
      }
      if (o.filter === "bw") {
        // Two levels only: brightness moves the cut-off, contrast has no meaning here.
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = l < 165 - add ? 0 : 255;
      } else {
        if (o.filter === "grayscale") r = g = b = 0.299 * r + 0.587 * g + 0.114 * b;
        r = lut[r > 255 ? 255 : r | 0]!;
        g = lut[g > 255 ? 255 : g | 0]!;
        b = lut[b > 255 ? 255 : b | 0]!;
      }
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
    }
  }
  return img;
}

/** The full page pipeline: straighten, then enhance. Returns the result and how sharp it is. */
export function renderPage(src: Raster, quad: Quad, o: Enhance, maxEdge: number) {
  const { width, height } = warpSize(quad, src.width, src.height, maxEdge);
  const flat = warp(src, quad, width, height);
  const sharp = sharpness(flat);
  const ex = exposure(flat);
  return { raster: enhance(flat, o), sharp, exposure: ex };
}
