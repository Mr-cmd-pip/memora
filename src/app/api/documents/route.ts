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

export const runtime = "nodejs";

const err = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

/**
 * Upload a PDF or TXT file. Only the extracted text is stored, privately for the uploader.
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
    const doc = await extractDocument(filename, bytes);
    const saved = await db.document.create({
      data: {
        userId: user.id,
        filename,
        mimeType: doc.mimeType,
        sizeBytes: file.size,
        pageCount: doc.pageCount,
        charCount: doc.charCount,
        pages: JSON.stringify(doc.pages),
      },
      select: { id: true },
    });
    return NextResponse.json({ ok: true, id: saved.id, pageCount: doc.pageCount, charCount: doc.charCount });
  } catch (e) {
    if (e instanceof ExtractError) return err(e.message, 422);
    log.error("upload.failed", { userId: user.id }, e);
    return err("Something went wrong while processing the file.", 500);
  }
}
