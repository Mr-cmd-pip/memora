import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { LIMITS, rateLimit, resetRateLimit, type RateResult } from "./rate-limit";
import { log } from "./logger";

/**
 * Rate limits for sign-in, sign-up, password reset and email sending, counted in the database.
 *
 * The in-memory limiter in rate-limit.ts only sees one server instance, so on a host that runs
 * several (or restarts often, like Vercel) it is easy to get around. These limits matter most for
 * guessing passwords, so their counts are shared by every instance. Keys are hashed: the table
 * never holds an email address or IP.
 *
 * If the database can't be reached (or the table doesn't exist yet), this falls back to the
 * in-memory limiter instead of failing, so a problem here can never lock everyone out.
 */

type DurableName = "loginPerEmailIp" | "loginPerEmail" | "loginPerIp" | "registerPerIp" | "passwordChange" | "resetPerIp" | "resetPerEmail" | "emailSend" | "emailConfirm" | "accountDelete" | "scanOcr" | "scanAi";

const keyOf = (name: string, id: string) => createHash("sha256").update(`${name}:${id}`).digest("hex");
let lastPrune = 0;

export async function limitDurable(name: DurableName, id: string, now = Date.now()): Promise<RateResult> {
  const [max, windowMs] = LIMITS[name];
  const key = keyOf(name, id);
  try {
    const hits = await db.rateHit.findMany({
      where: { key, at: { gt: new Date(now - windowMs) } },
      orderBy: { at: "asc" },
      select: { at: true },
    });
    if (hits.length >= max) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((hits[0]!.at.getTime() + windowMs - now) / 1000)) };
    }
    await db.rateHit.create({ data: { key, at: new Date(now) } });
    // Housekeeping, at most once a minute per instance: nothing is needed after a day.
    if (now - lastPrune > 60_000) {
      lastPrune = now;
      void db.rateHit.deleteMany({ where: { at: { lt: new Date(now - 24 * 3600_000) } } }).catch(() => {});
    }
    return { ok: true };
  } catch (error) {
    log.warn("rate_limit.fallback", { limit: name, error: error instanceof Error ? error.message : String(error) });
    return rateLimit(`${name}:${id}`, max, windowMs, now);
  }
}

/** Forget an identity's attempts (after a successful sign-in). */
export async function resetDurable(name: DurableName, id: string) {
  resetRateLimit(`${name}:${id}`);
  await db.rateHit.deleteMany({ where: { key: keyOf(name, id) } }).catch(() => {});
}

/** The first failed check among several, or null when all pass. */
export async function firstBlocked(checks: Promise<RateResult>[]): Promise<{ ok: false; retryAfterSec: number } | null> {
  const results = await Promise.all(checks);
  return results.find((r): r is { ok: false; retryAfterSec: number } => !r.ok) ?? null;
}
