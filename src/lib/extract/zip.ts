import "server-only";
import { fromBufferPromise, type Entry, type ZipFile } from "yauzl";
import { ExtractError } from "./errors";

/*
 * A defensive ZIP reader, used for .zip uploads and for the ZIP containers inside .docx and
 * .pptx files (before any other library unpacks them).
 *
 * - Sizes are counted from the bytes actually inflated, not from the archive's own headers,
 *   so a lying header can't smuggle a ZIP bomb past the limits.
 * - Total size, per-entry size, entry count and compression ratio are all capped.
 * - Unsafe names (absolute paths, "..", backslashes, drive letters) reject the whole archive:
 *   yauzl validates every name, and we check again before using a name as a label.
 * - Encrypted entries, symlinks and nested archives are never opened.
 */

export type ZipLimits = {
  /** Most entries listed in the central directory (directories included). */
  maxEntries: number;
  /** Most bytes inflated across all files read. */
  maxTotalBytes: number;
  /** Most bytes inflated for one file. */
  maxEntryBytes: number;
  /** Largest uncompressed/compressed ratio allowed for an entry over 1 MB. */
  maxRatio: number;
};

export const ARCHIVE_LIMITS: ZipLimits = {
  maxEntries: 500,
  maxTotalBytes: 60 * 1024 * 1024,
  maxEntryBytes: 16 * 1024 * 1024,
  maxRatio: 120,
};

/** Office files are ZIPs of XML; their parts are small and compress well. */
export const OFFICE_LIMITS: ZipLimits = {
  maxEntries: 3000,
  maxTotalBytes: 80 * 1024 * 1024,
  maxEntryBytes: 40 * 1024 * 1024,
  maxRatio: 250,
};

/** Inflated bytes allowed across one whole upload, shared by an archive and the Office files inside it. */
export type InflateBudget = { left: number };

export type ZipEntryInfo = { name: string; size: number; compressedSize: number; encrypted: boolean; symlink: boolean; directory: boolean };

/** True when an entry name is safe to show and can't point outside the archive. */
export function safeEntryName(name: string) {
  if (!name || name.length > 400) return false;
  if (name.includes("\\") || name.includes("\u0000")) return false;
  if (name.startsWith("/") || /^[a-z]:/i.test(name)) return false;
  return !name.split("/").some((part) => part === ".." || part === ".");
}

const isSymlink = (e: Entry) => {
  // Unix mode bits live in the top 16 bits of the external attributes when made on Unix.
  const madeBy = (e.versionMadeBy >> 8) & 0xff;
  const mode = (e.externalFileAttributes >>> 16) & 0xffff;
  return madeBy === 3 && (mode & 0o170000) === 0o120000;
};

/**
 * Open a ZIP held in memory and hand each safe file entry to `visit`, which decides whether
 * to read it. Read entries are inflated with all limits enforced.
 */
export async function readZip(
  bytes: Uint8Array,
  limits: ZipLimits,
  visit: (info: ZipEntryInfo, read: () => Promise<Uint8Array>) => Promise<void>,
  budget?: InflateBudget,
) {
  let zip: ZipFile;
  try {
    zip = await fromBufferPromise(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), {
      lazyEntries: true,
      decodeStrings: true,
      validateEntrySizes: true,
      strictFileNames: true,
    });
  } catch (e) {
    throw unsafeOrBroken(e);
  }
  if (zip.entryCount > limits.maxEntries) {
    zip.close();
    throw new ExtractError(`This archive has too many files (${zip.entryCount.toLocaleString("en-US")}; the limit is ${limits.maxEntries}).`);
  }

  let total = 0;
  const entries = zip.eachEntry();
  try {
    for (;;) {
      let step: IteratorResult<Entry>;
      try {
        step = await entries.next();
      } catch (e) {
        throw unsafeOrBroken(e);
      }
      if (step.done) break;
      const entry = step.value;
      const name = entry.fileName;
      if (!safeEntryName(name)) throw new ExtractError("This archive contains unsafe file paths and was rejected.");
      const info: ZipEntryInfo = {
        name,
        size: entry.uncompressedSize,
        compressedSize: entry.compressedSize,
        encrypted: entry.isEncrypted(),
        symlink: isSymlink(entry),
        directory: name.endsWith("/"),
      };
      const current = entry;
      await visit(info, async () => {
        if (info.directory || info.symlink) throw new ExtractError(`"${name}" isn't a regular file.`);
        if (info.encrypted) throw new ExtractError(`"${name}" is password-protected.`);
        // Check the declared sizes first (cheap), then count real bytes while inflating.
        if (info.size > limits.maxEntryBytes || total + info.size > limits.maxTotalBytes || (budget && info.size > budget.left)) throw tooBig();
        if (info.size > 1024 * 1024 && info.size / Math.max(1, info.compressedSize) > limits.maxRatio) throw tooBig();
        const stream = await zip.openReadStreamPromise(current);
        const parts: Buffer[] = [];
        let n = 0;
        try {
          for await (const chunk of stream as AsyncIterable<Buffer>) {
            n += chunk.length;
            total += chunk.length;
            if (budget) budget.left -= chunk.length;
            if (n > limits.maxEntryBytes || total > limits.maxTotalBytes || (budget && budget.left < 0)) throw tooBig();
            parts.push(chunk);
          }
        } catch (e) {
          stream.destroy();
          if (e instanceof ExtractError) throw e;
          throw new ExtractError("This archive is damaged and couldn't be read.");
        }
        return new Uint8Array(Buffer.concat(parts, n));
      });
    }
  } finally {
    await entries.return?.(undefined).catch(() => {});
    zip.close();
  }
}

const tooBig = () => new ExtractError("This archive expands to too much data and was rejected.");

function unsafeOrBroken(e: unknown) {
  if (e instanceof ExtractError) return e;
  const msg = String((e as Error)?.message ?? "");
  if (/invalid characters|invalid relative path|absolute path/i.test(msg)) {
    return new ExtractError("This archive contains unsafe file paths and was rejected.");
  }
  return new ExtractError("This archive is damaged or isn't a ZIP file.");
}
