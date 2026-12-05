import { crc32, deflateSync } from "node:zlib";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { readPageImage, sameOrigin, toRequestImage } from "@/lib/scan/server";
import { uncertainWords } from "@/lib/extract/ocr";
import { LIMITS } from "@/lib/rate-limit";
import { MAX_PAGE_BYTES } from "@/lib/scan/limits";

/** A valid greyscale PNG of the given size. */
function png(w: number, h: number) {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  const raw = Buffer.alloc((w + 1) * h, 200);
  for (let y = 0; y < h; y++) raw[y * (w + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const post = (file: Blob | null, headers: Record<string, string> = {}) => {
  const form = new FormData();
  if (file) form.set("image", file, "page.png");
  return new NextRequest("http://localhost:3000/api/scan/ocr", { method: "POST", body: form, headers });
};

describe("same-origin check", () => {
  const withOrigin = (origin: string | null, host = "cardio.app") => new NextRequest("https://cardio.app/api/scan/ocr", { method: "POST", headers: { ...(origin ? { origin } : {}), host } });
  it("accepts the site's own origin, including behind a proxy", () => {
    expect(sameOrigin(withOrigin("https://cardio.app"))).toBe(true);
    const proxied = new NextRequest("http://internal:3000/x", { method: "POST", headers: { origin: "https://cardio.app", "x-forwarded-host": "cardio.app", host: "internal:3000" } });
    expect(sameOrigin(proxied)).toBe(true);
  });
  it("rejects other sites and a missing origin", () => {
    expect(sameOrigin(withOrigin("https://evil.example"))).toBe(false);
    expect(sameOrigin(withOrigin(null))).toBe(false);
    expect(sameOrigin(withOrigin("not a url"))).toBe(false);
  });
});

describe("readPageImage", () => {
  it("accepts a real image and hashes it", async () => {
    const r = await readPageImage(post(new Blob([new Uint8Array(png(64, 64))], { type: "image/png" })));
    if ("error" in r) throw new Error("rejected");
    expect(r.bytes.length).toBeGreaterThan(50);
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("rejects a missing file, a non-image and a too-small image", async () => {
    const missing = await readPageImage(post(null));
    expect("error" in missing && missing.error.status).toBe(400);
    const text = await readPageImage(post(new Blob(["just some text pretending to be a photo"], { type: "image/png" })));
    expect("error" in text && text.error.status).toBe(422);
    const tiny = await readPageImage(post(new Blob([new Uint8Array(png(2, 2))], { type: "image/png" })));
    expect("error" in tiny && tiny.error.status).toBe(422);
  });
  it("rejects an oversized upload by declared length and by actual size", async () => {
    const declared = await readPageImage(post(new Blob([new Uint8Array(png(64, 64))]), { "content-length": String(MAX_PAGE_BYTES + 200_000) }));
    expect("error" in declared && declared.error.status).toBe(413);
    const big = Buffer.concat([png(64, 64), Buffer.alloc(MAX_PAGE_BYTES)]);
    const actual = await readPageImage(post(new Blob([new Uint8Array(big)], { type: "image/png" })));
    expect("error" in actual && actual.error.status).toBe(413);
  });
  it("labels the image type for the AI request from its bytes, not its name", () => {
    expect(toRequestImage(new Uint8Array(png(16, 16))).mime).toBe("image/png");
    expect(toRequestImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0])).mime).toBe("image/jpeg");
  });
});

describe("uncertain words", () => {
  const block = (words: [string, number][]) => [{ paragraphs: [{ lines: [{ words: words.map(([text, confidence]) => ({ text, confidence })) }] }] }];
  it("lists only low-confidence words, lowest first, without duplicates or noise", () => {
    const out = uncertainWords(block([["clear", 96], ["thylakoid", 41], ["Rubisco", 55], ["thylakoid", 62], ["|", 10], ["a", 20], ["...", 30]]));
    expect(out).toEqual([{ text: "thylakoid", confidence: 41 }, { text: "Rubisco", confidence: 55 }]);
  });
  it("copes with no blocks at all", () => {
    expect(uncertainWords(null)).toEqual([]);
    expect(uncertainWords(undefined)).toEqual([]);
  });
});

describe("limits", () => {
  it("has per-account limits for reading pages, with AI stricter than local OCR", () => {
    expect(LIMITS.scanOcr[0]).toBeGreaterThan(LIMITS.scanAi[0]);
    expect(LIMITS.scanAi[0]).toBeGreaterThan(0);
  });
});
