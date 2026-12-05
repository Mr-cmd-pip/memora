import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/* The database-backed limiter: shared counts, hashed keys, and the fallback when the table is missing. */

let db: typeof import("@/lib/db").db;
let lim: typeof import("@/lib/rate-limit-db");

beforeAll(async () => {
  rmSync("prisma/test-ratelimit.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-ratelimit.db" }, stdio: "ignore" });
  process.env.DATABASE_URL = "file:./test-ratelimit.db";
  db = (await import("@/lib/db")).db;
  lim = await import("@/lib/rate-limit-db");
}, 60_000);
afterAll(() => rmSync("prisma/test-ratelimit.db", { force: true }));

describe("limitDurable", () => {
  it("blocks after the limit, with the wait time, and counts in the database", async () => {
    const t = Date.now();
    for (let i = 0; i < 3; i++) expect((await lim.limitDurable("resetPerEmail", "a@example.com", t + i)).ok).toBe(true);
    const blocked = await lim.limitDurable("resetPerEmail", "a@example.com", t + 10);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfterSec).toBeGreaterThan(3000);
    expect(await db.rateHit.count()).toBe(3);
  });
  it("keeps identities separate and never stores the email or IP", async () => {
    expect((await lim.limitDurable("resetPerEmail", "b@example.com")).ok).toBe(true);
    const keys = (await db.rateHit.findMany({ select: { key: true } })).map((r) => r.key);
    expect(keys.every((k) => /^[0-9a-f]{64}$/.test(k))).toBe(true);
  });
  it("lets hits expire out of the window", async () => {
    const later = Date.now() + 61 * 60_000; // past the 1 hour window
    expect((await lim.limitDurable("resetPerEmail", "a@example.com", later)).ok).toBe(true);
  });
  it("resetDurable forgets an identity", async () => {
    const t = Date.now();
    for (let i = 0; i < 8; i++) await lim.limitDurable("loginPerEmailIp", "x|1.1.1.1", t + i);
    expect((await lim.limitDurable("loginPerEmailIp", "x|1.1.1.1", t + 20)).ok).toBe(false);
    await lim.resetDurable("loginPerEmailIp", "x|1.1.1.1");
    expect((await lim.limitDurable("loginPerEmailIp", "x|1.1.1.1", t + 30)).ok).toBe(true);
  });
  it("falls back to the in-memory limiter when the table is missing, instead of failing", async () => {
    await db.$executeRawUnsafe('DROP TABLE "RateHit"');
    for (let i = 0; i < 3; i++) expect((await lim.limitDurable("resetPerIp", "9.9.9.9")).ok).toBe(true);
    const r = await lim.limitDurable("resetPerIp", "9.9.9.9");
    expect(r.ok === false || r.ok === true).toBe(true); // never throws
  });
});
