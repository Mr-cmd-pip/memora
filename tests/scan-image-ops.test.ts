import { describe, expect, it } from "vitest";
import {
  BLURRY_BELOW,
  DEFAULT_ENHANCE,
  FULL_QUAD,
  applyHomography,
  detectDocument,
  enhance,
  isValidQuad,
  orderQuad,
  quadArea,
  renderPage,
  rotateQuad,
  rotateRaster,
  sharpness,
  squareToQuad,
  warp,
  warpSize,
  type Pt,
  type Quad,
  type Raster,
} from "@/lib/scan/image-ops";

const raster = (w: number, h: number, fill: (x: number, y: number) => [number, number, number]): Raster => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fill(x, y);
      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  return { data, width: w, height: h };
};
const px = (r: Raster, x: number, y: number) => r.data[(y * r.width + x) * 4]!;

/** Point-in-convex-polygon (pixels). */
const inside = (poly: Pt[], x: number, y: number) => {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (c !== 0) s = s || Math.sign(c);
    if (c !== 0 && Math.sign(c) !== s) return false;
  }
  return true;
};

/** A dark desk with a pale, slightly skewed page covered in lines of "text". */
const photoOfPage = (corners: Quad, w = 640, h = 480) => {
  const poly = corners.map((p) => ({ x: p.x * w, y: p.y * h }));
  return raster(w, h, (x, y) => {
    if (!inside(poly, x, y)) return [55, 50, 48];
    return y % 14 < 3 && x % 40 < 28 ? [30, 30, 40] : [236, 234, 228];
  });
};

describe("geometry", () => {
  it("maps the unit square's corners and centre like a projective transform", () => {
    const quad: Pt[] = [
      { x: 100, y: 80 },
      { x: 520, y: 40 },
      { x: 600, y: 440 },
      { x: 60, y: 400 },
    ];
    const H = squareToQuad(quad);
    for (const [i, [u, v]] of [[0, 0], [1, 0], [1, 1], [0, 1]].entries()) {
      const p = applyHomography(H, u!, v!);
      expect(p.x).toBeCloseTo(quad[i]!.x, 4);
      expect(p.y).toBeCloseTo(quad[i]!.y, 4);
    }
    // The centre of a perspective-distorted rectangle sits where its diagonals cross.
    const c = applyHomography(H, 0.5, 0.5);
    const [p0, p1, p2, p3] = quad as [Pt, Pt, Pt, Pt];
    const r = { x: p2.x - p0.x, y: p2.y - p0.y };
    const q = { x: p3.x - p1.x, y: p3.y - p1.y };
    const t = ((p1.x - p0.x) * q.y - (p1.y - p0.y) * q.x) / (r.x * q.y - r.y * q.x);
    expect(c.x).toBeCloseTo(p0.x + t * r.x, 3);
    expect(c.y).toBeCloseTo(p0.y + t * r.y, 3);
  });

  it("orders corners and checks convexity", () => {
    const q = orderQuad([
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.1, y: 0.9 },
    ]);
    expect(q[0]).toEqual({ x: 0.1, y: 0.1 });
    expect(q[2]).toEqual({ x: 0.9, y: 0.9 });
    expect(isValidQuad(q)).toBe(true);
    expect(quadArea(q)).toBeCloseTo(0.64);
    // A bow-tie (crossed corners) is rejected, so a dragged corner can't flip the page inside out.
    expect(isValidQuad([q[0], q[2], q[1], q[3]])).toBe(false);
    expect(isValidQuad([q[0], q[0], q[0], q[0]])).toBe(false);
  });

  it("sizes the straightened page from its edges and never upscales beyond maxEdge", () => {
    expect(warpSize(FULL_QUAD, 4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(warpSize(FULL_QUAD, 800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });
});

describe("straightening", () => {
  it("crops an axis-aligned region exactly", () => {
    const src = raster(100, 80, (x, y) => [x * 2, y * 3, 7]);
    const quad: Quad = [{ x: 0.2, y: 0.25 }, { x: 0.7, y: 0.25 }, { x: 0.7, y: 0.75 }, { x: 0.2, y: 0.75 }];
    const out = warp(src, quad, 50, 40);
    expect(out.width).toBe(50);
    // Output pixel (0,0) is source pixel (20,20) to within resampling.
    expect(Math.abs(px(out, 0, 0) - 20 * 2)).toBeLessThan(3);
    expect(Math.abs(px(out, 49, 39) - 69 * 2)).toBeLessThan(4);
  });

  it("makes a rotated, skewed page upright", () => {
    // Page painted with a red mark near its top-left corner, drawn into a rotated quad.
    const corners: Quad = [{ x: 0.25, y: 0.1 }, { x: 0.9, y: 0.25 }, { x: 0.75, y: 0.9 }, { x: 0.1, y: 0.75 }];
    const w = 400;
    const h = 300;
    const poly = corners.map((p) => ({ x: p.x * w, y: p.y * h }));
    const H = squareToQuad(poly);
    // Paint by sampling the page with the inverse: scan the unit square finely and splat.
    const src = raster(w, h, () => [40, 40, 40]);
    for (let v = 0; v < 1; v += 0.002)
      for (let u = 0; u < 1; u += 0.002) {
        const p = applyHomography(H, u, v);
        const i = ((Math.round(p.y) * w + Math.round(p.x)) * 4) | 0;
        const red = u < 0.15 && v < 0.15;
        src.data[i] = red ? 230 : 240;
        src.data[i + 1] = red ? 20 : 240;
        src.data[i + 2] = red ? 20 : 240;
      }
    const out = warp(src, corners, 200, 260);
    const at = (x: number, y: number) => [out.data[(y * 200 + x) * 4]!, out.data[(y * 200 + x) * 4 + 1]!];
    expect(at(10, 10)[1]).toBeLessThan(80); // red mark top-left (green channel low)
    expect(at(150, 220)[1]).toBeGreaterThan(150); // paper elsewhere
    expect(at(150, 20)[1]).toBeGreaterThan(150);
    expect(at(20, 220)[1]).toBeGreaterThan(150);
  });

  it("rotates pixels and corners the same way", () => {
    const src = raster(6, 4, (x, y) => (x === 5 && y === 0 ? [255, 0, 0] : [0, 0, 0]));
    const turned = rotateRaster(src, 1);
    expect([turned.width, turned.height]).toEqual([4, 6]);
    // The top-right pixel moves to the bottom-right after a clockwise quarter turn.
    expect(px(turned, 3, 5)).toBe(255);
    expect(px(turned, 3, 0)).toBe(0);
    expect(rotateRaster(rotateRaster(src, 2), 2).data).toEqual(src.data);
    const q = rotateQuad([{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }], 1);
    expect(q[0].x).toBeCloseTo(0.1);
    expect(q[0].y).toBeCloseTo(0.1);
    expect(isValidQuad(q)).toBe(true);
  });
});

describe("finding the page", () => {
  it("finds the corners of a skewed page on a darker desk", () => {
    const truth: Quad = [{ x: 0.14, y: 0.1 }, { x: 0.86, y: 0.16 }, { x: 0.8, y: 0.92 }, { x: 0.1, y: 0.86 }];
    const found = detectDocument(photoOfPage(truth));
    expect(found.found).toBe(true);
    for (let i = 0; i < 4; i++) {
      expect(Math.abs(found.quad[i]!.x - truth[i]!.x)).toBeLessThan(0.035);
      expect(Math.abs(found.quad[i]!.y - truth[i]!.y)).toBeLessThan(0.035);
    }
  });

  it("falls back to the whole frame when the picture is all paper or all desk", () => {
    expect(detectDocument(raster(320, 240, () => [235, 235, 230]))).toEqual({ quad: FULL_QUAD, found: false });
    expect(detectDocument(raster(320, 240, () => [40, 40, 40]))).toEqual({ quad: FULL_QUAD, found: false });
  });
});

describe("quality checks", () => {
  const text = raster(640, 480, (x, y) => (y % 12 < 4 && x % 30 < 20 ? [20, 20, 20] : [240, 240, 240]));
  /** Simple box blur for the test. */
  const blur = (src: Raster, r: number): Raster =>
    raster(src.width, src.height, (x, y) => {
      let s = 0;
      let n = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = Math.min(src.width - 1, Math.max(0, x + dx));
          const yy = Math.min(src.height - 1, Math.max(0, y + dy));
          s += px(src, xx, yy);
          n++;
        }
      const v = s / n;
      return [v, v, v];
    });

  it("scores sharp text well above the blur threshold and blurred text below it", () => {
    const sharp = sharpness(text);
    const soft = sharpness(blur(text, 8));
    expect(sharp).toBeGreaterThan(BLURRY_BELOW * 3);
    expect(soft).toBeLessThan(BLURRY_BELOW);
  });
});

describe("enhancement", () => {
  // Left side lit, right side in shadow, with a dark line of text on each side.
  const shaded = () =>
    raster(300, 200, (x, y) => {
      const light = 245 - (x / 300) * 125;
      const ink = y === 100 || y === 101 || y === 102;
      const v = ink ? light * 0.25 : light;
      return [v, v, v];
    });

  it("evens out a shadow so paper is uniformly light and text stays dark", () => {
    const out = enhance(shaded(), { ...DEFAULT_ENHANCE, filter: "original", shadows: true });
    expect(px(out, 20, 40)).toBeGreaterThan(225);
    expect(px(out, 280, 40)).toBeGreaterThan(225);
    expect(px(out, 280, 101)).toBeLessThan(120);
  });

  it("leaves the shadow alone when shadow reduction is off", () => {
    const out = enhance(shaded(), { ...DEFAULT_ENHANCE, filter: "original", shadows: false, contrast: 0 });
    expect(px(out, 280, 40)).toBeLessThan(150);
  });

  it("black & white produces only two levels, and brightness moves the cut-off", () => {
    const base = enhance(shaded(), { ...DEFAULT_ENHANCE, filter: "bw" });
    expect(new Set(Array.from(base.data).filter((_, i) => i % 4 === 0))).toEqual(new Set([0, 255]));
    const gray = raster(10, 10, () => [150, 150, 150]);
    expect(px(enhance(gray, { ...DEFAULT_ENHANCE, filter: "bw", shadows: false }), 5, 5)).toBe(0);
    const g2 = raster(10, 10, () => [150, 150, 150]);
    expect(px(enhance(g2, { ...DEFAULT_ENHANCE, filter: "bw", shadows: false, brightness: 30 }), 5, 5)).toBe(255);
  });

  it("grayscale equalises the channels", () => {
    const out = enhance(raster(8, 8, () => [200, 40, 90]), { ...DEFAULT_ENHANCE, filter: "grayscale", shadows: false });
    expect(out.data[0]).toBe(out.data[1]);
    expect(out.data[1]).toBe(out.data[2]);
  });

  it("renders a whole page: straightened, sized, and scored", () => {
    const truth: Quad = [{ x: 0.14, y: 0.1 }, { x: 0.86, y: 0.16 }, { x: 0.8, y: 0.92 }, { x: 0.1, y: 0.86 }];
    const photo = photoOfPage(truth, 800, 600);
    const { quad } = detectDocument(photo);
    const page = renderPage(photo, quad, DEFAULT_ENHANCE, 500);
    expect(Math.max(page.raster.width, page.raster.height)).toBe(500);
    expect(page.sharp).toBeGreaterThan(BLURRY_BELOW);
    // Straightened: the desk has been cropped away, so the corners are paper.
    expect(px(page.raster, 4, 4)).toBeGreaterThan(200);
  });
});
