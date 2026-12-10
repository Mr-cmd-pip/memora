import "server-only";
import { ExtractError } from "./errors";
import { checkImage } from "./image-check";
import type { OcrLine } from "@/lib/scan/cleanup";

export { checkImage, MAX_IMAGE_PIXELS } from "./image-check";

/** Most images recognised in one upload (a ZIP of photos, for example). */
export const MAX_OCR_IMAGES = 12;
/** Overall time allowed for text recognition in one upload. */
const OCR_BUDGET_MS = 120_000;

/** A word the recogniser wasn't sure about, for the reader to check. */
export type UncertainWord = { text: string; confidence: number };
export type OcrResult = { text: string; confidence: number; uncertain: UncertainWord[]; /** Every recognised word with its confidence, line by line, for the cleanup pass. */ lines: OcrLine[] };

/** Tesseract page-segmentation modes used: a uniform block of text, or columns of varying size. */
export type Psm = "3" | "4" | "6";

/** Words below this confidence (0–100) are offered for checking. */
export const UNCERTAIN_BELOW = 70;
const MAX_UNCERTAIN = 40;

type Blocks = { paragraphs?: { lines?: { words?: { text?: string; confidence?: number }[] }[] }[] }[] | null | undefined;

/** Distinct low-confidence words, lowest first. Single characters and bare punctuation are noise. */
export function uncertainWords(blocks: Blocks): UncertainWord[] {
  const seen = new Map<string, number>();
  for (const b of blocks ?? [])
    for (const p of b.paragraphs ?? [])
      for (const l of p.lines ?? [])
        for (const w of l.words ?? []) {
          const text = (w.text ?? "").trim();
          const conf = w.confidence ?? 100;
          if (conf >= UNCERTAIN_BELOW || !/[\p{L}\p{N}]{2,}/u.test(text)) continue;
          seen.set(text, Math.min(seen.get(text) ?? 100, Math.round(conf)));
        }
  return [...seen].map(([text, confidence]) => ({ text, confidence })).sort((a, b) => a.confidence - b.confidence).slice(0, MAX_UNCERTAIN);
}

/** Words with their confidence, one array per recognised line. */
export function wordLines(blocks: Blocks): OcrLine[] {
  const out: OcrLine[] = [];
  for (const b of blocks ?? [])
    for (const p of b.paragraphs ?? [])
      for (const l of p.lines ?? []) {
        const words = (l.words ?? []).map((w) => ({ text: (w.text ?? "").trim(), conf: w.confidence ?? 0 })).filter((w) => w.text);
        if (words.length) out.push(words);
      }
  return out;
}

/**
 * Recognise text in images on this server (Tesseract, English), so only the text is ever sent
 * to an AI provider. One worker is shared by all images in an upload and always terminated.
 */
export async function createOcr() {
  const [{ createWorker }, { default: eng }] = await Promise.all([import("tesseract.js"), import("@tesseract.js-data/eng")]);
  // cacheMethod "none": the server's filesystem may be read-only, and the data ships with the app.
  const worker = await createWorker("eng", 1, { langPath: eng.langPath, gzip: eng.gzip, cacheMethod: "none" });
  const deadline = Date.now() + OCR_BUDGET_MS;
  let used = 0;
  return {
    async recognize(bytes: Uint8Array, name: string, psm: Psm = "3"): Promise<OcrResult> {
      if (++used > MAX_OCR_IMAGES) throw new ExtractError(`Up to ${MAX_OCR_IMAGES} images can be read in one upload.`);
      const left = deadline - Date.now();
      if (left < 2000) throw new ExtractError("Reading text from the images took too long. Upload fewer images at a time.");
      checkImage(bytes, name);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ExtractError("Reading text from the images took too long. Upload fewer images at a time.")), left);
      });
      try {
        await worker.setParameters({ tessedit_pageseg_mode: psm as never });
        const { data } = await Promise.race([worker.recognize(Buffer.from(bytes), {}, { text: true, blocks: true }), timeout]);
        return { text: data.text ?? "", confidence: data.confidence ?? 0, uncertain: uncertainWords(data.blocks), lines: wordLines(data.blocks) };
      } catch (e) {
        if (e instanceof ExtractError) throw e;
        throw new ExtractError(`"${name}" couldn't be read as an image.`);
      } finally {
        clearTimeout(timer);
      }
    },
    async close() {
      await worker.terminate().catch(() => {});
    },
  };
}

export type Ocr = Awaited<ReturnType<typeof createOcr>>;
