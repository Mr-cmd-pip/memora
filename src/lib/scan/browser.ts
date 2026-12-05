import { AI_LONG_EDGE, JPEG_QUALITY } from "./limits";
import type { Raster } from "./image-ops";

/** Longest side kept for the stored original of each page. Enough for a crisp 2000px result after cropping. */
export const ORIGINAL_LONG_EDGE = 2800;

const canvasOf = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

async function bitmapOf(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  try {
    // Phone photos carry a rotation in their metadata: honour it so pages aren't sideways.
    const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
    } catch {
      throw new Error("That file couldn't be opened as an image.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Decode an image into pixels no larger than `maxEdge` on the long side. */
export async function decodeToRaster(blob: Blob, maxEdge: number): Promise<Raster> {
  const bmp = await bitmapOf(blob);
  try {
    const k = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const c = canvasOf(w, h);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Your browser can't process images.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp.source, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h);
    return { data: d.data, width: w, height: h };
  } finally {
    bmp.close();
  }
}

/**
 * Encode pixels as JPEG. Re-encoding through a canvas drops all metadata (GPS position, camera model,
 * timestamps), so nothing but the picture leaves the device.
 */
export function rasterToBlob(r: Raster, quality = JPEG_QUALITY): Promise<Blob> {
  const c = canvasOf(r.width, r.height);
  const ctx = c.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Your browser can't process images."));
  ctx.putImageData(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height), 0, 0);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("The image couldn't be saved."))), "image/jpeg", quality));
}

/** A photo or upload, upright, metadata-free and no larger than the working size. */
export async function normalizeImage(blob: Blob): Promise<Blob> {
  return rasterToBlob(await decodeToRaster(blob, ORIGINAL_LONG_EDGE), 0.9);
}

/** A smaller JPEG of an already-processed page, for AI providers. */
export async function shrinkForAi(blob: Blob): Promise<Blob> {
  const r = await decodeToRaster(blob, AI_LONG_EDGE);
  return rasterToBlob(r, 0.8);
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Small preview for the page strip. Returns an object URL the caller must revoke. */
export async function thumbnailUrl(blob: Blob, edge = 200): Promise<string> {
  const r = await decodeToRaster(blob, edge);
  return URL.createObjectURL(await rasterToBlob(r, 0.7));
}

/** Image types accepted from the gallery. HEIC is converted by most phones' file pickers; if not, it's rejected with a clear message. */
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_UPLOAD_IMAGE_BYTES = 25 * 1024 * 1024;

export function checkUpload(file: File): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    return /heic|heif/i.test(file.type + file.name) ? `"${file.name}" is a HEIC photo. Choose "Most Compatible" in your camera settings, or share it as a JPEG.` : `"${file.name}" isn't a JPEG, PNG or WebP image.`;
  }
  if (file.size > MAX_UPLOAD_IMAGE_BYTES) return `"${file.name}" is larger than 25 MB.`;
  return null;
}
