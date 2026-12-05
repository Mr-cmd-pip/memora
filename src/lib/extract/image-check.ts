import "server-only";
import { ExtractError } from "./errors";
import { imageSize, sniffImage } from "./text";

/** Largest image (in pixels) accepted for text recognition. Checked from the header, before decoding. */
export const MAX_IMAGE_PIXELS = 40_000_000;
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

