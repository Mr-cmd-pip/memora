import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { AiError } from "@/lib/ai";
import { limitDurable } from "@/lib/rate-limit-db";
import { retryMessage } from "@/lib/rate-limit";
import { log } from "@/lib/logger";
import { err, readPageAi, readPageImage, sameOrigin } from "@/lib/scan/server";

export const runtime = "nodejs";
export const maxDuration = 300;

const STATUS: Record<AiError["code"], number> = {
  not_configured: 503,
  busy: 429,
  timeout: 504,
  refused: 422,
  too_long: 413,
  invalid: 422,
  limit: 429,
  failed: 502,
  unavailable: 503,
  confirm: 409,
};

/**
 * Read one photographed page with an AI provider (handwriting, diagrams, equations, other languages).
 * The photo leaves this server only when the request says the student agreed to it.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return err("Please log in again.", 401);
  if (!sameOrigin(request)) return err("Cross-site request rejected.", 403);

  const rl = await limitDurable("scanAi", user.id);
  if (!rl.ok) return err(retryMessage(rl, "You've used the AI reader a lot"), 429);

  const page = await readPageImage(request);
  if ("error" in page) return page.error;
  if (page.form.get("consent") !== "yes") return err("Agree to send this photo to the AI provider first.", 409);

  try {
    const r = await readPageAi(user.id, page.bytes);
    return NextResponse.json({ ok: true, ...r, sha256: page.sha256 });
  } catch (e) {
    if (e instanceof AiError) return err(e.message, STATUS[e.code] ?? 500);
    log.error("scan.read_failed", { userId: user.id }, e);
    return err("We couldn't read that photo. Try again, or retake it in better light.", 500);
  }
}
