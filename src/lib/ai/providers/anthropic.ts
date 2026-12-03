import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { ProviderError, redact, type AiProvider, type StructuredRequest } from "../types";

// Optional third provider (off by default). Uses ANTHROPIC_API_KEY or an `ant auth login` profile.
const ENV = "ANTHROPIC_API_KEY";
let client: Anthropic | null = null;

function getClient() {
  client ??= new Anthropic({ maxRetries: 0 });
  return client;
}

const configured = () => !!(process.env[ENV] || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE);

function classify(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  if (e instanceof Anthropic.APIError) {
    const detail = redact(`${e.status ?? ""} ${e.message}`);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new ProviderError("anthropic", "auth", detail, e.status);
    if (e instanceof Anthropic.RateLimitError) return new ProviderError("anthropic", /credit|billing|quota/i.test(e.message) ? "quota" : "rate_limit", detail, 429);
    if (e instanceof Anthropic.OverloadedError) return new ProviderError("anthropic", "unavailable", detail, e.status);
    if (e instanceof Anthropic.APIConnectionTimeoutError) return new ProviderError("anthropic", "timeout", detail);
    if (e instanceof Anthropic.APIConnectionError) return new ProviderError("anthropic", "unavailable", detail);
    if (e instanceof Anthropic.ContentTooLargeError) return new ProviderError("anthropic", "too_long", detail, e.status);
    if (e instanceof Anthropic.NotFoundError) return new ProviderError("anthropic", "model_unavailable", detail, 404);
    if (e instanceof Anthropic.BadRequestError) return new ProviderError("anthropic", "bad_request", detail, 400);
    if ((e.status ?? 0) >= 500) return new ProviderError("anthropic", "unavailable", detail, e.status);
    return new ProviderError("anthropic", "bad_request", detail, e.status);
  }
  const msg = String((e as Error)?.message ?? e);
  if (/authentication/i.test(msg)) return new ProviderError("anthropic", "not_configured", "no credentials");
  return new ProviderError("anthropic", "unavailable", redact(msg));
}

export const anthropicProvider: AiProvider = {
  id: "anthropic",
  envVar: ENV,
  configured,
  keyHint: () => (process.env[ENV] ? process.env[ENV]!.slice(-4) : configured() ? "profile" : null),

  async generate<T extends z.ZodType>(req: StructuredRequest<T>, model: string) {
    try {
      const isOpus = model.startsWith("claude-opus");
      const r = await getClient().beta.messages.parse(
        {
          model,
          max_tokens: req.maxOutputTokens,
          // Server-side refusal fallback is only requested for Opus (Haiku has none).
          ...(isOpus ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
          output_config: { effort: req.effort, format: betaZodOutputFormat(req.schema) },
          system: req.system,
          messages: [{ role: "user", content: req.prompt }],
        },
        { timeout: req.timeoutMs },
      );
      if (r.stop_reason === "refusal") throw new ProviderError("anthropic", "refusal", "refusal");
      if (r.stop_reason === "max_tokens") throw new ProviderError("anthropic", "too_long", "max_tokens");
      if (r.parsed_output == null) throw new ProviderError("anthropic", "malformed", "no parsed output");
      return { data: r.parsed_output as z.infer<T>, inputTokens: r.usage.input_tokens, outputTokens: r.usage.output_tokens, model: r.model };
    } catch (e) {
      throw classify(e);
    }
  },

  async listModels() {
    try {
      const out: string[] = [];
      for await (const m of getClient().models.list()) out.push(m.id);
      return out.sort();
    } catch (e) {
      throw classify(e);
    }
  },
};
