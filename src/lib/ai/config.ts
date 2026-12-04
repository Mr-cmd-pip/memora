import "server-only";
import { z } from "zod";
import { db } from "../db";
import { MODES, PROVIDER_IDS, type Mode, type ProviderId } from "./types";

/*
 * AI configuration = built-in defaults, overridden by environment variables, overridden by
 * settings an administrator saves in the dashboard. Credentials are NEVER part of this: they
 * only come from server environment variables.
 */

/** Defaults chosen from models verified available to the configured Gemini key (see README). */
const DEFAULT_MODELS: Record<ProviderId, Record<Mode, string>> = {
  openai: { economy: "gpt-5-nano", balanced: "gpt-5-mini", comprehensive: "gpt-5" },
  gemini: { economy: "gemini-3.5-flash-lite", balanced: "gemini-3.5-flash", comprehensive: "gemini-3.8-flash" },
  anthropic: { economy: "claude-haiku-5-5", balanced: "claude-sonnet-5-5", comprehensive: "claude-opus-5-5" },
};

/**
 * USD per million tokens [input, output]. Used only for ESTIMATES. Anthropic prices are from
 * Anthropic's model documentation; OpenAI and Gemini defaults are unverified starting points:
 * set the real prices for your account in the admin dashboard. Models without a price show
 * "price not set" instead of a cost.
 */
const DEFAULT_PRICES: Record<string, [number, number]> = {
  "gpt-5-nano": [0.05, 0.4],
  "gpt-5-mini": [0.25, 2],
  "gpt-5": [1.25, 10],
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-5-5": [4, 20],
};

const limitsSchema = z.object({
  /** Per-user AI requests (provider calls) per hour and per day. */
  userRequestsPerHour: z.number().int().min(0).max(10_000),
  userRequestsPerDay: z.number().int().min(0).max(100_000),
  /** Per-user tokens (input + output) per day and per month. */
  userTokensPerDay: z.number().int().min(0),
  userTokensPerMonth: z.number().int().min(0),
  /** Whole-app tokens per day and per month (protects the shared API budget). */
  appTokensPerDay: z.number().int().min(0),
  appTokensPerMonth: z.number().int().min(0),
  /** Whole-app estimated spend per month in USD (0 = no dollar cap). */
  appUsdPerMonth: z.number().min(0),
  /** Concurrent AI requests per user and across the app. */
  userConcurrent: z.number().int().min(1).max(20),
  appConcurrent: z.number().int().min(1).max(50),
  /** Largest input sent in a single request (tokens, estimated). */
  maxInputTokensPerRequest: z.number().int().min(1000),
  /** Comprehensive jobs estimated above this many tokens need explicit confirmation. */
  comprehensiveConfirmTokens: z.number().int().min(0),
});
export type AiLimits = z.infer<typeof limitsSchema>;

const DEFAULT_LIMITS: AiLimits = {
  userRequestsPerHour: 40,
  userRequestsPerDay: 200,
  userTokensPerDay: 400_000,
  userTokensPerMonth: 4_000_000,
  appTokensPerDay: 3_000_000,
  appTokensPerMonth: 40_000_000,
  appUsdPerMonth: 0,
  userConcurrent: 2,
  appConcurrent: 6,
  maxInputTokensPerRequest: 24_000,
  comprehensiveConfirmTokens: 60_000,
};

export const settingsSchema = z.object({
  primary: z.enum(PROVIDER_IDS),
  fallback: z.enum(PROVIDER_IDS),
  fallbackEnabled: z.boolean(),
  enabled: z.object({ openai: z.boolean(), gemini: z.boolean(), anthropic: z.boolean() }),
  models: z.object({
    openai: z.object({ economy: z.string().min(1).max(80), balanced: z.string().min(1).max(80), comprehensive: z.string().min(1).max(80) }),
    gemini: z.object({ economy: z.string().min(1).max(80), balanced: z.string().min(1).max(80), comprehensive: z.string().min(1).max(80) }),
    anthropic: z.object({ economy: z.string().min(1).max(80), balanced: z.string().min(1).max(80), comprehensive: z.string().min(1).max(80) }),
  }),
  /** Which modes users may pick. */
  modesEnabled: z.object({ economy: z.boolean(), balanced: z.boolean(), comprehensive: z.boolean() }),
  prices: z.record(z.string().max(80), z.tuple([z.number().min(0), z.number().min(0)])),
  limits: limitsSchema,
});
export type AiSettings = z.infer<typeof settingsSchema>;

const asProvider = (v: string | undefined, d: ProviderId): ProviderId =>
  (PROVIDER_IDS as readonly string[]).includes(v ?? "") ? (v as ProviderId) : d;

function envDefaults(): AiSettings {
  const e = process.env;
  const models = structuredClone(DEFAULT_MODELS);
  // OPENAI_MODEL / GEMINI_MODEL set the Balanced model; *_MODEL_ECONOMY / *_MODEL_COMPREHENSIVE the others.
  for (const [p, prefix] of [["openai", "OPENAI"], ["gemini", "GEMINI"], ["anthropic", "ANTHROPIC"]] as const) {
    if (e[`${prefix}_MODEL`] && !/your_supported/i.test(e[`${prefix}_MODEL`]!)) models[p].balanced = e[`${prefix}_MODEL`]!;
    for (const m of MODES) {
      const v = e[`${prefix}_MODEL_${m.toUpperCase()}`];
      if (v) models[p][m] = v;
    }
  }
  // Google Gemini is the primary provider and Anthropic Claude the fallback. A provider without
  // credentials is skipped automatically. OpenAI remains available as an optional extra.
  const primary = asProvider(e.AI_PRIMARY_PROVIDER, "gemini");
  return {
    primary,
    fallback: asProvider(e.AI_FALLBACK_PROVIDER, primary === "anthropic" ? "gemini" : "anthropic"),
    fallbackEnabled: (e.AI_FALLBACK_ENABLED ?? "true") !== "false",
    enabled: { openai: !!e.OPENAI_API_KEY, gemini: true, anthropic: true },
    models,
    modesEnabled: { economy: true, balanced: true, comprehensive: true },
    prices: DEFAULT_PRICES,
    limits: DEFAULT_LIMITS,
  };
}

const KEY = "ai.settings";
let cached: { at: number; value: AiSettings } | null = null;

/** Effective settings (cached for a few seconds). */
export async function getAiSettings(): Promise<AiSettings> {
  if (cached && Date.now() - cached.at < 5000) return cached.value;
  const base = envDefaults();
  const row = await db.aiSetting.findUnique({ where: { key: KEY } }).catch(() => null);
  let value = base;
  if (row) {
    try {
      const saved = JSON.parse(row.value) as Partial<AiSettings>;
      const merged = {
        ...base,
        ...saved,
        enabled: { ...base.enabled, ...saved.enabled },
        modesEnabled: { ...base.modesEnabled, ...saved.modesEnabled },
        models: {
          openai: { ...base.models.openai, ...saved.models?.openai },
          gemini: { ...base.models.gemini, ...saved.models?.gemini },
          anthropic: { ...base.models.anthropic, ...saved.models?.anthropic },
        },
        prices: { ...base.prices, ...saved.prices },
        limits: { ...base.limits, ...saved.limits },
      };
      const parsed = settingsSchema.safeParse(merged);
      if (parsed.success) value = parsed.data;
    } catch {}
  }
  cached = { at: Date.now(), value };
  return value;
}

export async function saveAiSettings(next: AiSettings, by: string) {
  const value = settingsSchema.parse(next);
  await db.aiSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: JSON.stringify(value), updatedBy: by }, update: { value: JSON.stringify(value), updatedBy: by } });
  cached = null;
  return value;
}

export function priceFor(settings: AiSettings, model: string): [number, number] | null {
  return settings.prices[model] ?? null;
}

export function estimateCost(settings: AiSettings, model: string, inputTokens: number, outputTokens: number) {
  const p = priceFor(settings, model);
  return p ? (inputTokens * p[0] + outputTokens * p[1]) / 1_000_000 : null;
}

/* ---------- administrators ---------- */

/** Administrators are configured by email in ADMIN_EMAILS (comma-separated), set in the deployment environment. */
export function isAdminEmail(email: string | null | undefined) {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}
