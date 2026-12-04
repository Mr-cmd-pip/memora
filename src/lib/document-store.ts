import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import type { Extracted } from "./documents";

/** Fingerprint of a document's text, to spot the same material arriving in a different file. */
export const textFingerprint = (pages: string[]) =>
  createHash("sha256").update(pages.join("\n\n").toLowerCase().replace(/\s+/g, " ").trim()).digest("hex");

/**
 * Save extracted text as a private document. Section labels are stored in the `chunks` column
 * (JSON array, one label per page). If the user already has a document with identical text, the
 * new one records it in `duplicateOf` so the UI can point it out.
 */
export async function saveExtracted(userId: string, file: { filename: string; sizeBytes: number; sha256: string }, doc: Extracted) {
  // Same text in a different file: only documents of exactly the same length can match.
  const fingerprint = textFingerprint(doc.pages);
  const candidates = await db.document.findMany({ where: { userId, charCount: doc.charCount }, select: { id: true, filename: true, pages: true }, take: 20 });
  const same = candidates.find((c) => {
    try {
      return textFingerprint(JSON.parse(c.pages) as string[]) === fingerprint;
    } catch {
      return false;
    }
  });
  const saved = await db.document.create({
    data: {
      userId,
      filename: file.filename,
      mimeType: doc.mimeType,
      sizeBytes: file.sizeBytes,
      pageCount: doc.pageCount,
      charCount: doc.charCount,
      pages: JSON.stringify(doc.pages),
      chunks: JSON.stringify(doc.labels),
      format: doc.format,
      ocr: doc.ocr,
      sha256: file.sha256,
      duplicateOf: same?.id ?? "",
      statusReason: doc.warnings.join("\n").slice(0, 2000),
    },
    select: { id: true },
  });
  return { id: saved.id, sameTextAs: same?.filename ?? null };
}
