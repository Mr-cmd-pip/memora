import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createOcr, type OcrResult } from "@/lib/extract/ocr";
import { cleanLines } from "@/lib/scan/cleanup";
import { getDictionary } from "@/lib/scan/dictionary";
import { ExtractError } from "@/lib/extract/errors";
import { limitDurable } from "@/lib/rate-limit-db";
import { retryMessage } from "@/lib/rate-limit";
import { log } from "@/lib/logger";
import { err, readPageImage, sameOrigin } from "@/lib/scan/server";

export const runtime = "nodejs";
/** Mean word confidence (0–100) under which a second recognition pass is tried. */
const RETRY_BELOW = 45;
/** Prefer the pass that is both surer and has found more words. */
const quality = (r: OcrResult) => r.confidence * Math.sqrt(r.lines.reduce((n, l) => n + l.length, 0));
export const maxDuration = 120;

/**
 * Read the text of one photographed page on this server. The photo is held in memory for the
 * request and never stored; only the text goes back. No AI provider is involved.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return err("Please log in again.", 401);
  if (!sameOrigin(request)) return err("Cross-site request rejected.", 403);

  const rl = await limitDurable("scanOcr", user.id);
  if (!rl.ok) return err(retryMessage(rl, "You're scanning too fast"), 429);

  const page = await readPageImage(request);
  if ("error" in page) return page.error;

  const ocr = await createOcr().catch((e) => {
    log.error("scan.ocr_start_failed", { userId: user.id }, e);
    return null;
  });
  if (!ocr) return err("Text recognition isn't available right now. Try the AI read instead.", 503);
  try {
    // Block mode first (best on the masked layers); if the recogniser is mostly guessing, try column mode too.
    let r = await ocr.recognize(page.bytes, "This photo", "6");
    if (r.confidence < RETRY_BELOW) {
      const again = await ocr.recognize(page.bytes, "This photo", "4");
      if (quality(again) > quality(r)) r = again;
    }
    const cleaned = cleanLines(r.lines, { dict: await getDictionary() });
    // Only flag words that survived cleanup, so the reader isn't pointed at text that was replaced.
    const uncertain = r.uncertain.filter((u) => cleaned.text.includes(u.text));
    return NextResponse.json({ ok: true, text: cleaned.text, raw: r.text.trim(), confidence: Math.round(r.confidence), uncertain, unclear: cleaned.unclear, fixes: cleaned.fixes.length, sha256: page.sha256 });
  } catch (e) {
    if (e instanceof ExtractError) return err(e.message, 422);
    log.error("scan.ocr_failed", { userId: user.id }, e);
    return err("We couldn't read that photo. Try again, or retake it in better light.", 500);
  } finally {
    await ocr.close();
  }
}
