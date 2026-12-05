"use server";

import { revalidatePath } from "next/cache";
import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { AiError } from "@/lib/ai";
import { saveExtracted } from "@/lib/document-store";
import { MAX_DOCUMENTS, UPLOADS_PER_HOUR, type Extracted } from "@/lib/documents";
import { formatScanText, type FormatMode } from "@/lib/scan/server";
import { MAX_SCAN_CHARS, MAX_SCAN_PAGES } from "@/lib/scan/limits";
import { limit, retryMessage } from "@/lib/rate-limit";
import { log } from "@/lib/logger";
import { saveNote } from "@/actions/notes";
import type { ActionResult } from "@/lib/validation";

const pagesSchema = z
  .array(z.string().max(60_000))
  .min(1, "There's no text to save yet")
  .max(MAX_SCAN_PAGES)
  .refine((p) => p.join("").trim().length > 0, "There's no text to save yet")
  .refine((p) => p.join("\n\n").length <= MAX_SCAN_CHARS, `A scan can hold up to ${MAX_SCAN_CHARS.toLocaleString("en-US")} characters`);
const titleSchema = z.string().trim().min(1, "Give the scan a title").max(120);

const formatInput = z.object({
  title: titleSchema,
  text: z.string().max(MAX_SCAN_CHARS),
  mode: z.enum(["clean", "summary", "detailed", "reviewer", "keyterms"]),
});

/** Turn extracted text into formatted Markdown with the existing AI service. Nothing is saved. */
export async function formatScan(input: z.input<typeof formatInput>): Promise<ActionResult<{ markdown: string }>> {
  const user = await requireUser();
  const parsed = formatInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  try {
    const markdown = await formatScanText({ userId: user.id, title: parsed.data.title, text: parsed.data.text, mode: parsed.data.mode as FormatMode });
    return { ok: true, data: { markdown } };
  } catch (e) {
    if (e instanceof AiError) return { ok: false, error: e.message };
    log.error("scan.format_failed", { userId: user.id }, e);
    return { ok: false, error: "We couldn't format your scanned text. Try again, or use the original text instead." };
  }
}

const saveDocInput = z.object({ title: titleSchema, pages: pagesSchema });

/**
 * Keep the scanned text as a private document, one page per photo, so AI Studio can make
 * flashcards or summaries from it. Only text is stored, never the photos.
 */
export async function saveScanDocument(input: z.input<typeof saveDocInput>): Promise<ActionResult<{ id: string; duplicate: boolean }>> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = saveDocInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid scan" };

  const pages = parsed.data.pages.map((p) => p.trim()).filter(Boolean);
  const [recent, total] = await Promise.all([
    db.document.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600_000) } } }),
    db.document.count({ where: { userId: user.id } }),
  ]);
  const body = JSON.stringify(pages);
  const sha256 = createHash("sha256").update(body).digest("hex");
  // The same scan again: reuse what is already saved.
  const existing = await db.document.findFirst({ where: { userId: user.id, sha256 }, select: { id: true } });
  if (existing) return { ok: true, data: { id: existing.id, duplicate: true } };
  if (recent >= UPLOADS_PER_HOUR) return { ok: false, error: `You can add up to ${UPLOADS_PER_HOUR} documents per hour. Try again later.` };
  if (total >= MAX_DOCUMENTS) return { ok: false, error: `You can keep up to ${MAX_DOCUMENTS} documents. Delete some first.` };

  const doc: Extracted = {
    format: "scan",
    mimeType: "image/jpeg",
    pages,
    labels: pages.map((_, i) => `Page ${i + 1}`),
    unit: "page",
    pageCount: pages.length,
    charCount: pages.reduce((n, p) => n + p.length, 0),
    ocr: true,
    warnings: [],
  };
  const title = parsed.data.title.replace(/[\u0000-\u001f\\/]/g, "").trim() || "Scanned notes";
  const saved = await saveExtracted(user.id, { filename: title, sizeBytes: Buffer.byteLength(body), sha256 }, doc);
  revalidatePath("/ai");
  return { ok: true, data: { id: saved.id, duplicate: false } };
}

const saveNotesInput = z.object({
  title: titleSchema,
  pages: pagesSchema,
  /** One note for the whole scan, or one note per page. */
  as: z.enum(["one", "separate"]),
  folderId: z.string().max(64).nullable().optional(),
});

/** Save the (edited) scan as notes. Returns the ids so the app can open the first. */
export async function saveScanAsNotes(input: z.input<typeof saveNotesInput>): Promise<ActionResult<{ ids: string[] }>> {
  await requireUser();
  const parsed = saveNotesInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid scan" };
  const { title, as, folderId } = parsed.data;
  const pages = parsed.data.pages.map((p) => p.trim());
  const drafts =
    as === "one"
      ? [{ title, content: pages.length > 1 ? pages.map((p, i) => `## Page ${i + 1}\n\n${p}`).join("\n\n") : (pages[0] ?? "") }]
      : pages.flatMap((p, i) => (p ? [{ title: `${title} · Page ${i + 1}`.slice(0, 120), content: p }] : []));
  if (!drafts.length) return { ok: false, error: "There's no text to save yet" };

  const ids: string[] = [];
  for (const d of drafts) {
    const r = await saveNote(null, { title: d.title, description: "Scanned with the camera", subject: "", category: "", content: d.content, tags: ["scanned"], folderId: folderId ?? null }, { publish: true });
    if (!r.ok) {
      // Notes already created stay; say how far it got.
      return { ok: false, error: ids.length ? `Saved ${ids.length} of ${drafts.length} notes. ${r.error}` : r.error };
    }
    ids.push(r.data.id);
  }
  revalidatePath("/notes");
  return { ok: true, data: { ids } };
}
