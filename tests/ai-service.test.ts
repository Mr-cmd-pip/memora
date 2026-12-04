import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ERRORS, startFakeProviders, type FakeProviders } from "./helpers/fake-providers";

/*
 * AI service behaviour against a local stand-in for OpenAI and Gemini (no real requests,
 * no cost): fallback rules, retries, caching, usage records, quotas, error messages.
 * Uses its own SQLite database (prisma/test-ai.db), never dev.db.
 */

let fake: FakeProviders;
let svc: typeof import("@/lib/ai/service");
let ai: typeof import("@/lib/ai");
let db: typeof import("@/lib/db").db;
let userId = "";

const SOURCE = "Photosynthesis converts light energy into chemical energy in chloroplasts. Chlorophyll absorbs mostly blue and red light. ".repeat(3);
const CARDS = {
  cards: [
    { question: "What does photosynthesis convert?", answer: "Light energy into chemical energy.", difficulty: "easy", topic: "Photosynthesis" },
    { question: "Which light does chlorophyll absorb most?", answer: "Blue and red light.", difficulty: "medium", topic: "Chlorophyll" },
  ],
  note: "",
};

beforeAll(async () => {
  fake = await startFakeProviders();
  rmSync("prisma/test-ai.db", { force: true });
  rmSync("prisma/test-ai.db-journal", { force: true });
  const env = { ...process.env, DATABASE_URL: "file:./test-ai.db" };
  execSync("npx prisma migrate deploy", { env, stdio: "ignore" });
  Object.assign(process.env, {
    DATABASE_URL: "file:./test-ai.db",
    OPENAI_API_KEY: "sk-test-openai-0000000000001234",
    GOOGLE_GENERATIVE_AI_API_KEY: "AIzaTest-gemini-00000000000000005678",
    OPENAI_BASE_URL: `${fake.url}/v1`,
    GEMINI_BASE_URL: fake.url,
    AI_PRIMARY_PROVIDER: "openai",
    AI_FALLBACK_PROVIDER: "gemini",
    AI_FALLBACK_ENABLED: "true",
    AI_BACKOFF_BASE_MS: "5",
    ANTHROPIC_API_KEY: "sk-ant-test-0000000000009999",
    ANTHROPIC_BASE_URL: fake.url,
  });
  svc = await import("@/lib/ai/service");
  ai = await import("@/lib/ai");
  db = (await import("@/lib/db")).db;
  const u = await db.user.create({ data: { email: "t@example.com", username: "tester", name: "T", passwordHash: "x" } });
  userId = u.id;
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  await fake?.close();
  rmSync("prisma/test-ai.db", { force: true });
});

beforeEach(async () => {
  svc.resetCircuit("openai");
  svc.resetCircuit("gemini");
  fake.queue.openai.length = 0;
  fake.queue.gemini.length = 0;
  fake.queue.anthropic.length = 0;
  fake.calls.openai = 0;
  fake.calls.gemini = 0;
  fake.calls.anthropic = 0;
  svc.resetCircuit("anthropic");
  await db.aiCache.deleteMany();
  await db.aiUsage.deleteMany();
  await db.aiEvent.deleteMany();
});

const gen = (extra: Partial<Parameters<typeof ai.generateCards>[0]> = {}) =>
  ai.generateCards({ userId, title: "Bio", text: SOURCE, count: 5, difficulty: "medium", ...extra });

describe("AI service", () => {
  it("uses the primary provider and records usage", async () => {
    fake.queue.openai.push({ type: "ok", json: CARDS, inputTokens: 120, outputTokens: 80 });
    const r = await gen({ sourceLabel: "bio.pdf · p. 2" });
    expect(r.provider).toBe("openai");
    expect(r.fallback).toBe(false);
    expect(r.cards).toHaveLength(2);
    expect(r.cards[0]).toMatchObject({ topic: "Photosynthesis", difficulty: "easy", source: "bio.pdf · p. 2" });
    expect(fake.calls).toMatchObject({ openai: 1, gemini: 0 });
    const usage = await db.aiUsage.findMany();
    expect(usage).toHaveLength(1);
    expect(usage[0]).toMatchObject({ provider: "openai", status: "ok", inputTokens: 120, outputTokens: 80, fallback: false });
  });

  it("serves an identical request from the per-user cache without calling a provider", async () => {
    fake.queue.openai.push({ type: "ok", json: CARDS });
    await gen();
    const again = await gen();
    expect(again.cached).toBe(true);
    expect(fake.calls.openai).toBe(1);
    const hit = await db.aiUsage.findFirst({ where: { cached: true } });
    expect(hit?.tokensSaved).toBeGreaterThan(0);
  });

  it("does not share cache entries between users", async () => {
    const other = await db.user.create({ data: { email: `o${Date.now()}@example.com`, username: `o${Date.now()}`, name: "O", passwordHash: "x" } });
    fake.queue.openai.push({ type: "ok", json: CARDS }, { type: "ok", json: CARDS });
    await gen();
    const r = await gen({ userId: other.id });
    expect(r.cached).toBe(false);
    expect(fake.calls.openai).toBe(2);
  });

  it("falls back to Gemini immediately when OpenAI credits are exhausted (no retry)", async () => {
    fake.queue.openai.push({ type: "status", ...ERRORS.openaiNoCredits });
    fake.queue.gemini.push({ type: "ok", json: CARDS });
    const r = await gen();
    expect(r.provider).toBe("gemini");
    expect(r.fallback).toBe(true);
    expect(fake.calls).toMatchObject({ openai: 1, gemini: 1 });
    const events = await db.aiEvent.findMany();
    expect(events.map((e) => e.kind)).toEqual(expect.arrayContaining(["quota_exhausted", "fallback_used"]));
    // The provider is now skipped for a cooldown period instead of being called again.
    fake.queue.gemini.push({ type: "ok", json: CARDS });
    await gen({ count: 6 });
    expect(fake.calls.openai).toBe(1);
  });

  it("falls back immediately on a rejected key and raises an admin event", async () => {
    fake.queue.openai.push({ type: "status", ...ERRORS.openaiBadKey });
    fake.queue.gemini.push({ type: "ok", json: CARDS });
    const r = await gen();
    expect(r.provider).toBe("gemini");
    expect(fake.calls.openai).toBe(1);
    const ev = await db.aiEvent.findFirst({ where: { kind: "auth_failed" } });
    expect(ev?.message).toContain("OPENAI_API_KEY");
    // Never the key itself.
    expect(JSON.stringify(await db.aiEvent.findMany())).not.toContain("sk-test-openai");
  });

  it("retries an outage twice with backoff, tries the Economy model, then falls back", async () => {
    for (let i = 0; i < 6; i++) fake.queue.openai.push({ type: "status", ...ERRORS.openaiOutage });
    fake.queue.gemini.push({ type: "ok", json: CARDS });
    const r = await gen();
    expect(r.provider).toBe("gemini");
    // 3 attempts on the Balanced model, 3 on the Economy model, then the fallback provider.
    expect(fake.calls).toMatchObject({ openai: 6, gemini: 1 });
  });

  it("steps down to the provider's Economy model when the chosen model is overloaded", async () => {
    for (let i = 0; i < 3; i++) fake.queue.openai.push({ type: "status", ...ERRORS.openaiOutage });
    fake.queue.openai.push({ type: "ok", json: CARDS });
    const r = await gen();
    expect(r.provider).toBe("openai");
    expect(fake.calls).toMatchObject({ openai: 4, gemini: 0 });
  });

  it("recovers on retry after a transient rate limit without falling back", async () => {
    fake.queue.openai.push({ type: "status", ...ERRORS.openaiRateLimit }, { type: "ok", json: CARDS });
    const r = await gen();
    expect(r.provider).toBe("openai");
    expect(fake.calls).toMatchObject({ openai: 2, gemini: 0 });
  });

  it("retries malformed output once, then falls back", async () => {
    fake.queue.openai.push({ type: "raw", text: "{not json" }, { type: "raw", text: '{"cards": "nope"}' });
    fake.queue.gemini.push({ type: "ok", json: CARDS });
    const r = await gen();
    expect(r.provider).toBe("gemini");
    expect(fake.calls).toMatchObject({ openai: 2, gemini: 1 });
  });

  it("never falls back on a refusal", async () => {
    fake.queue.openai.push({ type: "refusal" });
    await expect(gen()).rejects.toMatchObject({ code: "refused" });
    expect(fake.calls.gemini).toBe(0);
  });

  it("never falls back on an invalid request", async () => {
    fake.queue.openai.push({ type: "status", ...ERRORS.openaiBadRequest });
    await expect(gen()).rejects.toMatchObject({ code: "failed" });
    expect(fake.calls.gemini).toBe(0);
  });

  it("reports truncated output as too long, not malformed, and does not fall back", async () => {
    fake.queue.openai.push({ type: "truncated", text: '{"cards":[{"question":"Wh' });
    await expect(gen()).rejects.toMatchObject({ code: "too_long" });
    expect(fake.calls.gemini).toBe(0);
  });

  it("treats a Gemini safety block as a refusal", async () => {
    fake.queue.openai.push({ type: "status", ...ERRORS.openaiNoCredits });
    fake.queue.gemini.push({ type: "refusal" });
    await expect(gen()).rejects.toMatchObject({ code: "refused" });
  });

  it("gives a clear 'temporarily unavailable' error when both providers are down", async () => {
    fake.queue.openai.push({ type: "status", ...ERRORS.openaiNoCredits });
    for (let i = 0; i < 6; i++) fake.queue.gemini.push({ type: "status", ...ERRORS.geminiOutage });
    const err = await gen().catch((e) => e);
    expect(err).toBeInstanceOf(ai.AiError);
    expect(err.code).toBe("unavailable");
    expect(err.message).not.toMatch(/sk-|AIza|openai|gemini/i);
  });

  it("classifies Gemini daily quota, bad key and retired models as fallback-eligible", async () => {
    const { geminiProvider } = await import("@/lib/ai/providers/gemini");
    const { CardsOutput } = ai;
    const req = { system: "s", prompt: "p", schema: CardsOutput, schemaName: "c", maxOutputTokens: 100, effort: "low" as const, timeoutMs: 5000 };
    for (const [b, kind] of [
      [ERRORS.geminiDailyQuota, "quota"],
      [ERRORS.geminiBadKey, "auth"],
      [ERRORS.geminiModelGone, "model_unavailable"],
    ] as const) {
      fake.queue.gemini.push({ type: "status", ...b });
      const e = await geminiProvider.generate(req, "gemini-x").catch((x) => x);
      expect(e.kind).toBe(kind);
      expect(e.fallback).toBe(true);
    }
  });

  it("does not fall back when fallback is disabled", async () => {
    process.env.AI_FALLBACK_ENABLED = "false";
    const { saveAiSettings, getAiSettings } = await import("@/lib/ai/config");
    // Settings are cached briefly; saving clears the cache.
    const s = await getAiSettings();
    await saveAiSettings({ ...s, fallbackEnabled: false }, "test");
    try {
      fake.queue.openai.push({ type: "status", ...ERRORS.openaiNoCredits });
      await expect(gen()).rejects.toMatchObject({ code: "unavailable" });
      expect(fake.calls.gemini).toBe(0);
    } finally {
      process.env.AI_FALLBACK_ENABLED = "true";
      await saveAiSettings({ ...s, fallbackEnabled: true }, "test");
    }
  });

  it("enforces the per-user hourly request limit before calling a provider", async () => {
    const { getAiSettings, saveAiSettings } = await import("@/lib/ai/config");
    const s = await getAiSettings();
    await saveAiSettings({ ...s, limits: { ...s.limits, userRequestsPerHour: 1 } }, "test");
    try {
      fake.queue.openai.push({ type: "ok", json: CARDS });
      await gen();
      await expect(gen({ count: 7 })).rejects.toMatchObject({ code: "limit" });
      expect(fake.calls.openai).toBe(1);
    } finally {
      await saveAiSettings(s, "test");
    }
  });

  it("stops at the app-wide token budget", async () => {
    const { getAiSettings, saveAiSettings } = await import("@/lib/ai/config");
    const s = await getAiSettings();
    await saveAiSettings({ ...s, limits: { ...s.limits, appTokensPerDay: 10 } }, "test");
    try {
      await expect(gen()).rejects.toMatchObject({ code: "limit" });
      expect(fake.calls.openai).toBe(0);
      expect(await db.aiEvent.count({ where: { kind: "budget_reached" } })).toBe(1);
    } finally {
      await saveAiSettings(s, "test");
    }
  });

  it("merges identical concurrent requests into one provider call", async () => {
    fake.queue.openai.push({ type: "ok", json: CARDS });
    const [a, b] = await Promise.all([gen(), gen()]);
    expect(a.cards).toEqual(b.cards);
    expect(fake.calls.openai).toBe(1);
  });

  it("Gemini primary falls back to Claude when Gemini is overloaded", async () => {
    const { getAiSettings, saveAiSettings } = await import("@/lib/ai/config");
    const s = await getAiSettings();
    await saveAiSettings({ ...s, primary: "gemini", fallback: "anthropic", fallbackEnabled: true, enabled: { ...s.enabled, anthropic: true } }, "test");
    try {
      // Balanced and Economy Gemini models both overloaded (3 attempts each), then Claude.
      for (let i = 0; i < 6; i++) fake.queue.gemini.push({ type: "status", ...ERRORS.geminiOutage });
      fake.queue.anthropic.push({ type: "ok", json: CARDS });
      const r = await gen();
      expect(r.provider).toBe("anthropic");
      expect(r.fallback).toBe(true);
      expect(fake.calls).toMatchObject({ gemini: 6, anthropic: 1, openai: 0 });
      const u = await db.aiUsage.findFirst({ where: { provider: "anthropic", status: "ok" } });
      expect(u?.model).toBe("claude-test");
    } finally {
      await saveAiSettings(s, "test");
    }
  });

  it("Claude refusals are not retried on another provider", async () => {
    const { getAiSettings, saveAiSettings } = await import("@/lib/ai/config");
    const s = await getAiSettings();
    await saveAiSettings({ ...s, primary: "anthropic", fallback: "gemini", fallbackEnabled: true, enabled: { ...s.enabled, anthropic: true } }, "test");
    try {
      fake.queue.anthropic.push({ type: "refusal" });
      await expect(gen()).rejects.toMatchObject({ code: "refused" });
      expect(fake.calls.gemini).toBe(0);
    } finally {
      await saveAiSettings(s, "test");
    }
  });

  it("estimates cost from configured prices", async () => {
    const { estimateCost, getAiSettings } = await import("@/lib/ai/config");
    const s = await getAiSettings();
    expect(estimateCost(s, "gpt-5-mini", 1_000_000, 0)).toBeCloseTo(s.prices["gpt-5-mini"]![0]);
    expect(estimateCost(s, "unknown-model", 1000, 1000)).toBeNull();
  });
});

describe("credential renewal", () => {
  it("computes the renewal date and warning state", async () => {
    const { openAiRenewal } = await import("@/lib/ai/credentials");
    process.env.OPENAI_KEY_CREATED_AT = "2026-01-01";
    process.env.OPENAI_KEY_RENEWAL_DAYS = "30";
    const day = 86400_000;
    const created = Date.UTC(2026, 0, 1);
    expect(openAiRenewal(created + 10 * day)).toMatchObject({ renewsOn: "2026-01-31", daysRemaining: 20, state: "ok" });
    expect(openAiRenewal(created + 25 * day)).toMatchObject({ daysRemaining: 5, state: "warning" });
    expect(openAiRenewal(created + 29.5 * day)).toMatchObject({ daysRemaining: 1, state: "urgent" });
    expect(openAiRenewal(created + 31 * day)).toMatchObject({ state: "expired" });
    process.env.OPENAI_KEY_CREATED_AT = "YYYY-MM-DD";
    expect(openAiRenewal().state).toBe("unknown");
    delete process.env.OPENAI_KEY_CREATED_AT;
  });

  it("redacts credentials from error details", async () => {
    const { redact } = await import("@/lib/ai/types");
    expect(redact("bad key sk-proj-abcdefghijklmnop and AIzaSyAbcdefghijklmnopqrstu")).not.toMatch(/abcdefghijklmnop/);
  });
});
