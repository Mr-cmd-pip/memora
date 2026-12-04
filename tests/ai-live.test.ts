import { execSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/*
 * LIVE provider checks: real requests with the keys in .env. Skipped unless AI_LIVE=1,
 * because they cost (a very small amount of) money and depend on the network.
 *   AI_LIVE=1 npx vitest run tests/ai-live.test.ts
 * Gemini is tested on its own; OpenAI and Claude only when their credentials are in .env; and a
 * real fallback (an invalid Gemini key → Claude) when Claude credentials are present.
 * Nothing printed or stored here contains a key.
 */

const live = process.env.AI_LIVE === "1";
const env: Record<string, string> = {};
if (live) {
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]!] = m[2]!.replace(/^"|"$/g, "");
  }
}

const SOURCE =
  "The mitochondrion is the site of aerobic respiration in eukaryotic cells. It produces most of the cell's ATP through oxidative phosphorylation, which takes place on the inner mitochondrial membrane. Mitochondria contain their own circular DNA.";

describe.skipIf(!live)("live providers", () => {
  let ai: typeof import("@/lib/ai");
  let svc: typeof import("@/lib/ai/service");
  let db: typeof import("@/lib/db").db;
  let userId = "";

  beforeAll(async () => {
    rmSync("prisma/test-live.db", { force: true });
    execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-live.db" }, stdio: "ignore" });
    Object.assign(process.env, {
      DATABASE_URL: "file:./test-live.db",
      OPENAI_API_KEY: env.OPENAI_API_KEY ?? "",
      GOOGLE_GENERATIVE_AI_API_KEY: env.GOOGLE_GENERATIVE_AI_API_KEY ?? "",
      ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY ?? "",
      AI_ENABLE_ANTHROPIC: env.AI_ENABLE_ANTHROPIC ?? "",
      AI_PRIMARY_PROVIDER: "gemini",
      AI_FALLBACK_PROVIDER: "anthropic",
      AI_FALLBACK_ENABLED: "true",
    });
    ai = await import("@/lib/ai");
    svc = await import("@/lib/ai/service");
    db = (await import("@/lib/db")).db;
    userId = (await db.user.create({ data: { email: "live@example.com", username: "live", name: "L", passwordHash: "x" } })).id;
  }, 60_000);

  afterAll(async () => {
    await db?.$disconnect();
    rmSync("prisma/test-live.db", { force: true });
  });

  it.skipIf(!env.OPENAI_API_KEY)("OpenAI: real structured call (or a correctly classified account error)", async () => {
    const { openaiProvider } = await import("@/lib/ai/providers/openai");
    const r = await openaiProvider
      .generate({ system: ai.SYSTEM, prompt: `${ai.wrap("Cells", SOURCE)}\n\nMake 2 flashcards.`, schema: ai.CardsOutput, schemaName: "flashcards", maxOutputTokens: 3000, effort: "low", timeoutMs: 90_000 }, "gpt-5-nano")
      .catch((e) => e);
    console.log("openai:", r?.kind ? `error ${r.kind} (${r.status ?? ""})` : `ok, ${r.data.cards.length} cards, ${r.inputTokens}+${r.outputTokens} tokens`);
    if (r?.kind) expect(["quota", "rate_limit", "unavailable"]).toContain(r.kind);
    else expect(r.data.cards.length).toBeGreaterThan(0);
  }, 120_000);

  it("Gemini: real structured call", async () => {
    const { geminiProvider } = await import("@/lib/ai/providers/gemini");
    const r = await geminiProvider.generate(
      { system: ai.SYSTEM, prompt: `${ai.wrap("Cells", SOURCE)}\n\nMake 2 flashcards.`, schema: ai.CardsOutput, schemaName: "flashcards", maxOutputTokens: 3000, effort: "low", timeoutMs: 90_000 },
      "gemini-3.5-flash-lite",
    );
    console.log("gemini:", `ok, ${r.data.cards.length} cards, ${r.inputTokens}+${r.outputTokens} tokens, model ${r.model}`);
    expect(r.data.cards.length).toBeGreaterThan(0);
    expect(r.data.cards[0]!.question.length).toBeGreaterThan(5);
  }, 120_000);

  it.skipIf(!env.ANTHROPIC_API_KEY && env.AI_ENABLE_ANTHROPIC !== "true")("Claude: real structured call with the Economy model", async () => {
    const { anthropicProvider } = await import("@/lib/ai/providers/anthropic");
    const r = await anthropicProvider.generate(
      { system: ai.SYSTEM, prompt: `${ai.wrap("Cells", SOURCE)}\n\nMake 2 flashcards.`, schema: ai.CardsOutput, schemaName: "flashcards", maxOutputTokens: 4000, effort: "low", timeoutMs: 90_000 },
      "claude-haiku-5-5",
    );
    console.log("claude:", `ok, ${r.data.cards.length} cards, ${r.inputTokens}+${r.outputTokens} tokens`);
    expect(r.data.cards.length).toBeGreaterThan(0);
  }, 120_000);

  it.skipIf(!env.ANTHROPIC_API_KEY && env.AI_ENABLE_ANTHROPIC !== "true")("invalid Gemini key is classified as auth and falls back to real Claude", async () => {
    const real = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "AIzaInvalidKeyForFallbackTest00000000";
    svc.resetCircuit("gemini");
    try {
      const r = await ai.generateCards({ userId, title: "Cells", text: SOURCE, count: 3, difficulty: "easy", mode: "economy" });
      console.log("fallback:", r.provider, r.fallback, r.cards.length, "cards");
      expect(r.provider).toBe("anthropic");
      expect(r.fallback).toBe(true);
      const ev = await db.aiEvent.findFirst({ where: { kind: "auth_failed" } });
      expect(ev!.message).not.toContain("AIzaInvalid");
    } finally {
      process.env.GOOGLE_GENERATIVE_AI_API_KEY = real;
      svc.resetCircuit("gemini");
    }
  }, 180_000);

  it("Gemini end to end through the AI service (cache on repeat)", async () => {
    const r = await ai.generateCards({ userId, title: "Cells", text: SOURCE, count: 3, difficulty: "easy", mode: "economy" });
    console.log("service:", r.provider, r.cards.length, "cards");
    expect(r.provider).toBe("gemini");
    const again = await ai.generateCards({ userId, title: "Cells", text: SOURCE, count: 3, difficulty: "easy", mode: "economy" });
    expect(again.cached).toBe(true);
  }, 180_000);

  it("connectivity check lists Gemini models", async () => {
    const { verifyConnectivity } = await import("@/lib/ai/credentials");
    const g = await verifyConnectivity("gemini");
    console.log("models:", g.ok ? g.models!.length : g.error);
    expect(g.ok).toBe(true);
    expect(g.models).toContain("gemini-3.5-flash-lite");
  }, 60_000);
});
