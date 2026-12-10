import { describe, expect, it } from "vitest";
import { analyzeLayout, layerRaster, removeRuling, sauvola } from "@/lib/scan/layout";
import type { Raster } from "@/lib/scan/image-ops";

/** A white page with dark rectangles standing in for words (a 7 px-high "x-height"). */
function page(w: number, h: number, words: [number, number, number][], ruling: number[] = []): Raster {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  const dot = (x: number, y: number) => {
    const p = (y * w + x) * 4;
    data[p] = data[p + 1] = data[p + 2] = 20;
  };
  for (const y of ruling) for (let x = 0; x < w; x++) dot(x, y);
  // Each "word" is a block of ink with holes, so it reads as a cluster of strokes rather than a slab.
  for (const [x0, y0, len] of words) for (let x = x0; x < x0 + len; x++) for (let y = y0; y < y0 + 10; y++) if ((x + y) % 5 !== 0) dot(x, y);
  return { data, width: w, height: h };
}

describe("sauvola", () => {
  it("marks dark pen on paper and leaves flat paper blank, even under a shadow", () => {
    const img = page(200, 60, [[40, 25, 60]]);
    for (let i = 0; i < img.data.length; i += 4) img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(img.data[i]!, i / 4 > 6000 ? 150 : 255);
    const ink = sauvola(img);
    expect(ink.reduce((n, v) => n + v, 0)).toBeGreaterThan(200);
    expect(ink[2]).toBe(0);
  });
});

describe("removeRuling", () => {
  it("erases a long thin line but not a stroke that crosses it", () => {
    const w = 300;
    const h = 40;
    const img = page(w, h, [], [20]);
    // A vertical stroke through the rule (a letter's stem).
    for (let y = 12; y < 30; y++) for (let x = 100; x < 103; x++) img.data[(y * w + x) * 4] = 20;
    const ink = sauvola(img);
    expect(removeRuling(ink, w, h)).toBeGreaterThan(0);
    expect(ink[20 * w + 200]).toBe(0);
    expect(ink[20 * w + 101]).toBe(1);
  });
  it("leaves a short underline alone", () => {
    const w = 300;
    const img = page(w, 40, []);
    for (let x = 50; x < 110; x++) img.data[(20 * w + x) * 4] = img.data[(20 * w + x) * 4 + 1] = img.data[(20 * w + x) * 4 + 2] = 20;
    const ink = sauvola(img);
    removeRuling(ink, w, 40);
    expect(ink[20 * w + 80]).toBe(1);
  });
});

describe("analyzeLayout", () => {
  it("returns no regions for a blank page", () => {
    expect(analyzeLayout(page(300, 200, [])).regions).toEqual([]);
  });
  it("reads columns left to right and separates a right-margin note", () => {
    const words: [number, number, number][] = [];
    for (let row = 0; row < 6; row++) words.push([20, 20 + row * 28, 260]);
    words.push([720, 40, 130], [720, 68, 130]);
    const L = analyzeLayout(page(900, 220, words));
    const kinds = L.regions.map((r) => r.kind);
    expect(kinds[0]).toBe("main");
    expect(kinds.at(-1)).toBe("side");
    expect(L.regions.at(-1)!.x).toBeGreaterThan(600);
  });
  it("keeps a broken line together instead of calling its right half a side note", () => {
    const L = analyzeLayout(page(900, 100, [[20, 30, 480], [540, 30, 120]]));
    expect(L.regions.every((r) => r.kind === "main")).toBe(true);
  });
});

describe("layerRaster", () => {
  it("paints the other layer paper-white and keeps the chosen one's pixels", () => {
    const img = page(900, 220, [[20, 20, 260], [720, 40, 130]]);
    const L = analyzeLayout(img);
    const main = layerRaster(img, L, "main")!;
    const px = (r: Raster, x: number, y: number) => r.data[(y * r.width + x) * 4]!;
    expect(px(main, 751, 45)).toBe(255);
    expect(px(img, 751, 45)).toBeLessThan(100);
    expect(layerRaster(img, L, "side")).not.toBeNull();
    expect(layerRaster(page(100, 100, []), analyzeLayout(page(100, 100, [])), "side")).toBeNull();
  });
});
