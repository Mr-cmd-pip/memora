import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import {
  ExtractError,
  MAX_DOCUMENTS,
  MAX_UPLOAD_BYTES,
  TOO_LARGE_MESSAGE,
  UPLOADS_PER_HOUR,
  extractDocument,
} from "@/lib/documents";
import { log } from "@/lib/logger";
import { saveExtracted } from "@/lib/document-store";

export const runtime = "nodejs";
// Text recognition and large archives can take a while.
export const maxDuration = 300;

const err = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

/**
 * Upload a document (PDF, Word, PowerPoint, Markdown, text, image or ZIP). Only the extracted
 * text is stored, privately for the uploader; the file itself is discarded.
 * A route handler (rather than a server action) so files up to the upload limit (see lib/upload-limits.ts) are accepted.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return err("Please log in again.", 401);

  // Same-origin only (the session cookie is SameSite=Lax; this is a second check).
  // Same rule Next uses for server actions: compare with the forwarded host when behind a proxy.
  // Browsers always send Origin on a POST, so a missing one is rejected too.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {}
  if (!originHost || !host || originHost !== host) {
    return err("Cross-site upload rejected.", 403);
  }

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) return err(TOO_LARGE_MESSAGE, 413);

  const [recent, total] = await Promise.all([
    db.document.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600_000) } } }),
    db.document.count({ where: { userId: user.id } }),
  ]);
  if (recent >= UPLOADS_PER_HOUR) return err(`You can upload up to ${UPLOADS_PER_HOUR} files per hour. Try again later.`, 429);
  if (total >= MAX_DOCUMENTS) return err(`You can keep up to ${MAX_DOCUMENTS} uploaded files. Delete some first.`, 400);

  let file: File | null = null;
  try {
    const form = await request.formData();
    const value = form.get("file");
    file = value instanceof File ? value : null;
  } catch {
    return err("The upload couldn't be read. Try again.", 400);
  }
  if (!file) return err("Choose a file to upload.", 400);
  if (file.size > MAX_UPLOAD_BYTES) return err(TOO_LARGE_MESSAGE, 413);

  const filename = file.name.replace(/[\u0000-\u001f\\/]/g, "").trim().slice(0, 200) || "document";
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // The same file uploaded again: reuse the earlier extraction (no work, no new copy).
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const existing = await db.document.findFirst({ where: { userId: user.id, sha256 }, select: { id: true, pageCount: true, charCount: true } });
    if (existing) return NextResponse.json({ ok: true, ...existing, duplicate: true, warnings: [] });

    const doc = await extractDocument(filename, bytes);
    const saved = await saveExtracted(user.id, { filename, sizeBytes: file.size, sha256 }, doc);
    return NextResponse.json({ ok: true, id: saved.id, pageCount: doc.pageCount, charCount: doc.charCount, duplicate: false, sameTextAs: saved.sameTextAs, warnings: doc.warnings });
  } catch (e) {
    if (e instanceof ExtractError) return err(e.message, 422);
    log.error("upload.failed", { userId: user.id }, e);
    return err("We couldn't read that file. Check that it isn't damaged or password-protected, then try again.", 500);
  }
}
