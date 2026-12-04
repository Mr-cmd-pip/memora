import "server-only";
import { ExtractError } from "./errors";
import { imageSize, sniffImage } from "./text";

/** Largest image (in pixels) accepted for text recognition. Checked from the header, before decoding. */
export const MAX_IMAGE_PIXELS = 40_000_000;
/** Most images recognised in one upload (a ZIP of photos, for example). */
export const MAX_OCR_IMAGES = 12;
/** Overall time allowed for text recognition in one upload. */
const OCR_BUDGET_MS = 120_000;

export type OcrResult = { text: string; confidence: number };

/** Check an image's type and dimensions without decoding it. Throws a user-facing error. */
export function checkImage(bytes: Uint8Array, name: string) {
  const kind = sniffImage(bytes);
  if (!kind) throw new ExtractError(`"${name}" isn't a PNG, JPEG or WebP image.`);
  const size = imageSize(bytes, kind);
  if (!size || size.width < 8 || size.height < 8) throw new ExtractError(`"${name}" couldn't be read as an image.`);
  if (size.width * size.height > MAX_IMAGE_PIXELS || size.width > 20_000 || size.height > 20_000) {
    throw new ExtractError(`"${name}" is too large (${size.width} × ${size.height} pixels). Resize it to under 40 megapixels.`);
  }
  return kind;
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
    async recognize(bytes: Uint8Array, name: string): Promise<OcrResult> {
      if (++used > MAX_OCR_IMAGES) throw new ExtractError(`Up to ${MAX_OCR_IMAGES} images can be read in one upload.`);
      const left = deadline - Date.now();
      if (left < 2000) throw new ExtractError("Reading text from the images took too long. Upload fewer images at a time.");
      checkImage(bytes, name);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ExtractError("Reading text from the images took too long. Upload fewer images at a time.")), left);
      });
      try {
        const { data } = await Promise.race([worker.recognize(Buffer.from(bytes)), timeout]);
        return { text: data.text ?? "", confidence: data.confidence ?? 0 };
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
