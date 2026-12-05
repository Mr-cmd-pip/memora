/**
 * In-process sliding-window rate limiter.
 *
 * Cardio runs as a single server instance (SQLite on one volume; see DEPLOYMENT.md),
 * so in-memory counters are authoritative. If you ever run several instances, move
 * these counters to a shared store such as Redis.
 */

type Bucket = { hits: number[] };
const buckets = new Map<string, Bucket>();
let lastSweep = 0;

function sweep(now: number) {
  // Drop idle buckets at most once a minute so memory stays bounded.
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, b] of buckets) {
    if (!b.hits.length || now - b.hits[b.hits.length - 1]! > 24 * 3600_000) buckets.delete(key);
  }
}

export type RateResult = { ok: true } | { ok: false; retryAfterSec: number };

/** Record one hit for `key` and report whether it is within `limit` hits per `windowMs`. */
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateResult {
  sweep(now);
  const b = buckets.get(key) ?? { hits: [] };
  b.hits = b.hits.filter((t) => now - t < windowMs);
  if (b.hits.length >= limit) {
    buckets.set(key, b);
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((b.hits[0]! + windowMs - now) / 1000)) };
  }
  b.hits.push(now);
  buckets.set(key, b);
  return { ok: true };
}

/** Forget a key (e.g. after a successful login). */
export function resetRateLimit(key: string) {
  buckets.delete(key);
}

export function retryMessage(r: { retryAfterSec: number }, what = "Too many attempts") {
  const mins = Math.ceil(r.retryAfterSec / 60);
  return `${what}. Please try again in ${r.retryAfterSec < 60 ? `${r.retryAfterSec} seconds` : `${mins} minute${mins === 1 ? "" : "s"}`}.`;
}

/** Limits used across the app: [max hits, window in ms]. */
export const LIMITS = {
  // Strict per account+IP pair: guessing from one place is slow, but nobody can lock
  // another person out by spamming their email from elsewhere...
  loginPerEmailIp: [8, 15 * 60_000],
  // ...while a looser per-account cap still bounds distributed guessing.
  loginPerEmail: [50, 15 * 60_000],
  loginPerIp: [40, 15 * 60_000],
  registerPerIp: [10, 60 * 60_000],
  passwordChange: [6, 15 * 60_000],
  profileUpdate: [30, 15 * 60_000],
  avatar: [20, 60 * 60_000],
  write: [180, 60_000], // notes/decks saves (autosave included)
  engage: [120, 60_000], // likes and bookmarks
  report: [20, 60 * 60_000],
  duplicate: [30, 60 * 60_000],
  visibility: [60, 60_000],
  study: [600, 60_000], // per-card ratings and session results
  open: [120, 60_000], // "recently opened" bookkeeping
  explore: [60, 60_000], // "Load more" and previews on Explore, per IP
  suggest: [120, 60_000], // search-as-you-type suggestions, per IP
  emailSend: [5, 60 * 60_000], // confirmation emails, per account
  emailConfirm: [30, 15 * 60_000], // using confirmation links, per IP
  resetPerIp: [10, 60 * 60_000], // password reset requests
  resetPerEmail: [3, 60 * 60_000],
  accountExport: [5, 60 * 60_000], // full data downloads, per account
  accountDelete: [5, 15 * 60_000], // password attempts when deleting an account
  scanOcr: [60, 60 * 60_000], // pages read with on-server text recognition, per account
  scanAi: [30, 60 * 60_000], // pages read with AI (uses the provider quota), per account
} as const satisfies Record<string, readonly [number, number]>;

export function limit(name: keyof typeof LIMITS, id: string) {
  const [max, windowMs] = LIMITS[name];
  return rateLimit(`${name}:${id}`, max, windowMs);
}
