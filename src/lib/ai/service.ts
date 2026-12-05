import "server-only";
import { createHash } from "node:crypto";
import type { z } from "zod";
import { db } from "../db";
import { log } from "../logger";
import { estimateCost, getAiSettings, type AiSettings } from "./config";
import { anthropicProvider } from "./providers/anthropic";
import { geminiProvider } from "./providers/gemini";
import { ProviderError, PROVIDER_LABELS, type AiProvider, type Mode, type ProviderErrorKind, type ProviderId, type RequestImage } from "./types";

export const PROVIDERS: Record<ProviderId, AiProvider> = { gemini: geminiProvider, anthropic: anthropicProvider };

/** An error whose message is safe to show to the user. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly code:
      | "not_configured"
      | "busy"
      | "timeout"
      | "refused"
      | "too_long"
      | "invalid"
      | "limit"
      | "failed"
      | "unavailable"
      | "confirm",
  ) {
    super(message);
  }
}

/* ---------- provider health (circuit breaker) ---------- */

type Circuit = { until: number; kind: ProviderErrorKind; detail: string };
const g = globalThis as unknown as {
  __aiCircuits?: Map<string, Circuit>;
  __aiInflight?: Map<string, Promise<unknown>>;
  __aiUserActive?: Map<string, number>;
  __aiAppActive?: { n: number };
  __aiEventThrottle?: Map<string, number>;
};
const circuits = (g.__aiCircuits ??= new Map());
const inflight = (g.__aiInflight ??= new Map());
const userActive = (g.__aiUserActive ??= new Map());
const appActive = (g.__aiAppActive ??= { n: 0 });
const eventThrottle = (g.__aiEventThrottle ??= new Map());

/** How long to stop sending requests to a provider after a failure of this kind. */
const COOLDOWN_MS: Partial<Record<ProviderErrorKind, number>> = {
  auth: 30 * 60_000,
  quota: 15 * 60_000,
  model_unavailable: 10 * 60_000,
  unavailable: 60_000,
  rate_limit: 30_000,
  timeout: 60_000,
};

/** Failures that usually affect one model rather than the whole account. */
const PER_MODEL = new Set<ProviderErrorKind>(["model_unavailable", "unavailable", "timeout"]);

function circuitKey(provider: ProviderId, model?: string) {
  return model ? `${provider}:${model}` : provider;
}

export function providerCircuit(provider: ProviderId, model?: string): Circuit | null {
  for (const key of [circuitKey(provider), ...(model ? [circuitKey(provider, model)] : [])]) {
    const c = circuits.get(key);
    if (c && c.until > Date.now()) return c;
    if (c) circuits.delete(key);
  }
  return null;
}

function tripCircuit(err: ProviderError, model: string) {
  const ms = COOLDOWN_MS[err.kind];
  if (!ms) return;
  // Model-specific problems block only that model; account problems block the provider.
  const key = PER_MODEL.has(err.kind) ? circuitKey(err.provider, model) : circuitKey(err.provider);
  circuits.set(key, { until: Date.now() + ms, kind: err.kind, detail: err.detail });
}

/** Clear a provider's circuit, e.g. after the credential is rotated or a manual test passes. */
export function resetCircuit(provider: ProviderId) {
  for (const key of [...circuits.keys()]) if (key === provider || key.startsWith(`${provider}:`)) circuits.delete(key);
}

/** Record an event for the admin dashboard. Repeated events of the same kind are throttled. */
export async function recordEvent(provider: ProviderId | "system", kind: string, message = "", throttleMs = 10 * 60_000) {
  const key = `${provider}:${kind}`;
  const last = eventThrottle.get(key) ?? 0;
  if (throttleMs && Date.now() - last < throttleMs) return;
  eventThrottle.set(key, Date.now());
  await db.aiEvent.create({ data: { provider, kind, message: message.slice(0, 500) } }).catch(() => {});
}

/* ---------- quotas ---------- */

const HOUR = 3600_000;
const DAY = 86400_000;
const startOfMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
};

async function tokensSince(since: Date, userId?: string) {
  const r = await db.aiUsage.aggregate({
    where: { createdAt: { gte: since }, cached: false, ...(userId ? { userId } : {}) },
    _sum: { inputTokens: true, outputTokens: true, costUsd: true },
  });
  return { tokens: (r._sum.inputTokens ?? 0) + (r._sum.outputTokens ?? 0), usd: r._sum.costUsd ?? 0 };
}

/** Throws an AiError if this user (or the whole app) is over a configured limit. */
export async function checkQuota(userId: string, settings: AiSettings, estimatedTokens = 0) {
  const L = settings.limits;
  const now = Date.now();
  const providerCall = { userId, cached: false, provider: { not: "none" }, status: { not: "not_configured" } };
  const [hourReq, dayReq, userDay, userMonth, appDay, appMonth] = await Promise.all([
    db.aiUsage.count({ where: { ...providerCall, createdAt: { gte: new Date(now - HOUR) } } }),
    db.aiUsage.count({ where: { ...providerCall, createdAt: { gte: new Date(now - DAY) } } }),
    tokensSince(new Date(now - DAY), userId),
    tokensSince(startOfMonth(), userId),
    tokensSince(new Date(now - DAY)),
    tokensSince(startOfMonth()),
  ]);
  if (hourReq >= L.userRequestsPerHour) throw new AiError(`You've reached the limit of ${L.userRequestsPerHour} AI requests per hour. Try again later.`, "limit");
  if (dayReq >= L.userRequestsPerDay) throw new AiError(`You've reached the daily limit of ${L.userRequestsPerDay} AI requests. Try again tomorrow.`, "limit");
  if (userDay.tokens + estimatedTokens > L.userTokensPerDay) throw new AiError("You've used today's AI allowance. Try again tomorrow, or use Economy mode for smaller requests.", "limit");
  if (userMonth.tokens + estimatedTokens > L.userTokensPerMonth) throw new AiError("You've used this month's AI allowance.", "limit");
  if (appDay.tokens + estimatedTokens > L.appTokensPerDay || appMonth.tokens + estimatedTokens > L.appTokensPerMonth || (L.appUsdPerMonth > 0 && appMonth.usd >= L.appUsdPerMonth)) {
    await recordEvent("system", "budget_reached", "App-wide AI budget reached; generation paused.", HOUR);
    throw new AiError("AI generation is temporarily unavailable because the app's usage budget has been reached. Please try again later.", "limit");
  }
}

/* ---------- main entry point ---------- */

export type RunOptions<T extends z.ZodType> = {
  userId: string;
  kind: string;
  mode: Mode;
  schema: T;
  schemaName: string;
  system: string;
  prompt: string;
  maxOutputTokens: number;
  /** Explicit cache key (e.g. per document chunk). Defaults to a hash of the full request. */
  cacheKey?: string;
  chunkHash?: string;
  /** Page photos to read. Their hashes are part of the cache key, so a different photo never reuses another's result. */
  images?: RequestImage[];
  /** Skip reading the cache (the user explicitly asked for something new). The result is still cached. */
  fresh?: boolean;
  /** Don't cache at all (e.g. one-off card regeneration). */
  noCache?: boolean;
  /** Validates/cleans the parsed result; throw ProviderError("malformed") to trigger a retry/fallback. */
  validate?: (data: z.infer<T>) => z.infer<T>;
};

export type RunResult<T> = { data: T; provider: ProviderId | "cache"; model: string; cached: boolean; fallback: boolean; inputTokens: number; outputTokens: number };

export const PROMPT_VERSION = 2;
/** What one photographed page is assumed to cost in input tokens, for quota estimates (providers charge roughly 260–1600). */
export const IMAGE_TOKENS = 1600;
const EFFORT: Record<Mode, "low" | "medium" | "high"> = { economy: "low", balanced: "medium", comprehensive: "high" };
const TIMEOUT: Record<Mode, number> = { economy: 90_000, balanced: 150_000, comprehensive: 240_000 };
/** Absolute ceiling on one logical request, across retries and fallback. */
const DEADLINE_MS = 6 * 60_000;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const estimateTokens = (text: string) => Math.ceil(text.length / 3.6);

/** The providers to try, in order, for this mode. */
export function providerOrder(settings: AiSettings): ProviderId[] {
  const order = [settings.primary];
  if (settings.fallbackEnabled && settings.fallback !== settings.primary) order.push(settings.fallback);
  return order.filter((p) => settings.enabled[p]);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runAi<T extends z.ZodType>(opts: RunOptions<T>): Promise<RunResult<z.infer<T>>> {
  const settings = await getAiSettings();
  if (!settings.modesEnabled[opts.mode]) throw new AiError(`${opts.mode[0]!.toUpperCase()}${opts.mode.slice(1)} mode is turned off. Choose another mode.`, "invalid");

  const key = opts.cacheKey ?? sha(JSON.stringify([PROMPT_VERSION, opts.kind, opts.mode, opts.schemaName, opts.system, opts.prompt, (opts.images ?? []).map((i) => sha(i.data))]));

  // 1. Cache (per user; never shared between users).
  if (!opts.noCache && !opts.fresh) {
    const hit = await db.aiCache.findUnique({ where: { userId_key: { userId: opts.userId, key } } });
    if (hit) {
      try {
        const data = opts.schema.parse(JSON.parse(hit.result));
        await Promise.all([
          db.aiCache.update({ where: { id: hit.id }, data: { hits: { increment: 1 }, lastUsedAt: new Date() } }),
          db.aiUsage.create({
            data: { userId: opts.userId, kind: opts.kind, mode: opts.mode, provider: "cache", model: hit.model, status: "cache_hit", cached: true, tokensSaved: hit.inputTokens + hit.outputTokens },
          }),
        ]);
        return { data, provider: "cache", model: hit.model, cached: true, fallback: false, inputTokens: 0, outputTokens: 0 };
      } catch {
        await db.aiCache.delete({ where: { id: hit.id } }).catch(() => {});
      }
    }
  }

  // 2. Identical request already running for this user? Share its result instead of paying twice.
  const flightKey = `${opts.userId}:${key}:${opts.fresh ? "fresh" : ""}`;
  const existing = inflight.get(flightKey);
  if (existing) return existing as Promise<RunResult<z.infer<T>>>;

  const p = execute(opts, settings, key);
  inflight.set(flightKey, p);
  try {
    return await p;
  } finally {
    inflight.delete(flightKey);
  }
}

async function execute<T extends z.ZodType>(opts: RunOptions<T>, settings: AiSettings, key: string): Promise<RunResult<z.infer<T>>> {
  const order = providerOrder(settings);
  if (!order.length) throw new AiError("AI generation is turned off on this server.", "not_configured");
  const configured = order.filter((p) => PROVIDERS[p].configured());
  if (!configured.length) throw new AiError("AI features aren't set up on this server yet. An administrator needs to add an AI provider key.", "not_configured");

  // 3. Quotas and concurrency.
  const estimate = estimateTokens(opts.system + opts.prompt) + (opts.images?.length ?? 0) * IMAGE_TOKENS + opts.maxOutputTokens / 3;
  if (estimateTokens(opts.prompt) > settings.limits.maxInputTokensPerRequest) {
    throw new AiError("This material is too large for one request. Select a shorter section.", "too_long");
  }
  await checkQuota(opts.userId, settings, estimate);
  const active = userActive.get(opts.userId) ?? 0;
  if (active >= settings.limits.userConcurrent) throw new AiError("You already have AI requests running. Wait for them to finish.", "busy");
  if (appActive.n >= settings.limits.appConcurrent) throw new AiError("The AI service is busy right now. Please try again in a minute.", "busy");
  userActive.set(opts.userId, active + 1);
  appActive.n++;

  const deadline = Date.now() + DEADLINE_MS;
  const errors: ProviderError[] = [];
  try {
    for (const [i, providerId] of configured.entries()) {
      const provider = PROVIDERS[providerId];
      const isFallback = i > 0 || providerId !== settings.primary;
      // If the mode's model is overloaded or unavailable, the provider's Economy model is tried
      // before moving on (overload is often per model, e.g. a busy "flash" while "flash-lite" works).
      const candidates = [...new Set([settings.models[providerId][opts.mode], settings.models[providerId].economy])];
      models: for (const [mi, model] of candidates.entries()) {
        const open = providerCircuit(providerId, model);
        if (open) {
          // Known to be failing: skip without spending a request (saves quota and time).
          errors.push(new ProviderError(providerId, open.kind, `skipped: ${open.detail}`));
          if (PER_MODEL.has(open.kind) && mi < candidates.length - 1) continue models;
          break models;
        }
        let attempt = 0;
        while (true) {
          const started = Date.now();
          try {
            const res = await provider.generate(
              {
                system: opts.system,
                prompt: opts.prompt,
                images: opts.images,
                schema: opts.schema,
                schemaName: opts.schemaName,
                maxOutputTokens: opts.maxOutputTokens,
                effort: EFFORT[opts.mode],
                timeoutMs: Math.min(TIMEOUT[opts.mode], Math.max(5000, deadline - Date.now())),
              },
              model,
            );
            let data = res.data;
            if (opts.validate) data = opts.validate(data);
            const cost = estimateCost(settings, model, res.inputTokens, res.outputTokens) ?? 0;
            await db.aiUsage.create({
              data: { userId: opts.userId, kind: opts.kind, mode: opts.mode, provider: providerId, model: res.model, status: "ok", inputTokens: res.inputTokens, outputTokens: res.outputTokens, costUsd: cost, fallback: isFallback, latencyMs: Date.now() - started },
            });
            if (isFallback) await recordEvent(providerId, "fallback_used", `Served by ${PROVIDER_LABELS[providerId]} after: ${errors.map((e) => `${e.provider} ${e.kind}`).join(", ")}`, 60_000);
            if (!opts.noCache) {
              await db.aiCache
                .upsert({
                  where: { userId_key: { userId: opts.userId, key } },
                  create: { userId: opts.userId, key, kind: opts.kind, chunkHash: opts.chunkHash ?? "", result: JSON.stringify(data), provider: providerId, model: res.model, inputTokens: res.inputTokens, outputTokens: res.outputTokens },
                  update: { result: JSON.stringify(data), provider: providerId, model: res.model, inputTokens: res.inputTokens, outputTokens: res.outputTokens, lastUsedAt: new Date() },
                })
                .catch(() => {});
            }
            return { data, provider: providerId, model: res.model, cached: false, fallback: isFallback, inputTokens: res.inputTokens, outputTokens: res.outputTokens };
          } catch (raw) {
            const err = raw instanceof ProviderError ? raw : raw instanceof AiError ? null : new ProviderError(providerId, "malformed", String((raw as Error)?.message ?? raw).slice(0, 200));
            if (!err) throw raw;
            errors.push(err);
            await db.aiUsage
              .create({ data: { userId: opts.userId, kind: opts.kind, mode: opts.mode, provider: providerId, model, status: `error:${err.kind}`, errorKind: err.kind, fallback: isFallback, latencyMs: Date.now() - started } })
              .catch(() => {});
            log.warn("ai.provider_error", { provider: providerId, model, kind: err.kind, status: err.status, attempt });

            if (err.kind === "auth") {
              log.error("ai.credential_rejected", { provider: providerId });
              await recordEvent(providerId, "auth_failed", `${PROVIDER_LABELS[providerId]} rejected its credential (${provider.envVar}). Update it in the deployment environment. ${err.detail}`);
            } else if (err.kind === "quota") {
              await recordEvent(providerId, "quota_exhausted", `${PROVIDER_LABELS[providerId]} quota or credits are exhausted. ${err.detail}`);
            } else if (err.kind === "model_unavailable") {
              await recordEvent(providerId, "model_unavailable", `Model "${model}" isn't available to this key. Choose another model in the AI dashboard. ${err.detail}`);
            } else if (err.kind === "unavailable" || err.kind === "timeout") {
              await recordEvent(providerId, "outage", `${PROVIDER_LABELS[providerId]} ${err.kind}. ${err.detail}`);
            }

            // Content/request problems: never retry or fall back.
            if (!err.fallback) throw userFacing(err);
            // Bounded retries with exponential backoff and jitter, within the overall deadline.
            if (attempt < err.retries && Date.now() < deadline - 10_000) {
              attempt++;
              const base = Number(process.env.AI_BACKOFF_BASE_MS) || 1000;
              await sleep(Math.min(8 * base, base * 2 ** (attempt - 1)) + Math.random() * (base * 0.4));
              continue;
            }
            tripCircuit(err, model);
            // Per-model problem: try the next model of this provider; otherwise the next provider.
            if (PER_MODEL.has(err.kind) && mi < candidates.length - 1) continue models;
            break models;
          }
        }
      }
    }
  } finally {
    userActive.set(opts.userId, Math.max(0, (userActive.get(opts.userId) ?? 1) - 1));
    if ((userActive.get(opts.userId) ?? 0) === 0) userActive.delete(opts.userId);
    appActive.n = Math.max(0, appActive.n - 1);
  }

  // Every eligible provider failed.
  if (errors.every((e) => e.kind === "not_configured")) {
    throw new AiError("AI features aren't set up on this server yet. An administrator needs to add an AI provider key.", "not_configured");
  }
  if (errors.length && errors.every((e) => e.kind === "malformed")) {
    throw new AiError("The AI returned an unexpected response. Please try again.", "invalid");
  }
  throw new AiError("AI generation is temporarily unavailable. Please try again in a few minutes.", "unavailable");
}

function userFacing(err: ProviderError): AiError {
  switch (err.kind) {
    case "refusal":
      return new AiError("The AI declined to process this material.", "refused");
    case "too_long":
      return new AiError("The response was cut off or the material is too large. Try fewer cards, Economy mode, or a shorter section.", "too_long");
    default:
      return new AiError("The AI service rejected this request. Try different material.", "failed");
  }
}

/** Exact input-token count from the primary provider when available; otherwise an estimate. */
export async function countInputTokens(system: string, prompt: string, mode: Mode): Promise<{ tokens: number; exact: boolean; provider?: ProviderId }> {
  const settings = await getAiSettings();
  for (const id of providerOrder(settings)) {
    const p = PROVIDERS[id];
    if (!p.configured() || !p.countTokens || providerCircuit(id)) continue;
    try {
      return { tokens: await p.countTokens(system, prompt, settings.models[id][mode]), exact: true, provider: id };
    } catch {
      // Counting is best-effort; fall through to the estimate.
    }
  }
  return { tokens: estimateTokens(system + prompt), exact: false };
}
