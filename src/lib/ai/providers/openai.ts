import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { ContentFilterFinishReasonError, LengthFinishReasonError } from "openai/core/error";
import type { z } from "zod";
import { ProviderError, redact, type AiProvider, type StructuredRequest } from "../types";

const ENV = "OPENAI_API_KEY";
let client: OpenAI | null = null;
let clientKey = "";

function getClient() {
  const key = process.env[ENV];
  if (!key) throw new ProviderError("openai", "not_configured");
  // Re-create the client if the key is rotated while the server runs.
  if (!client || clientKey !== key) {
    // maxRetries 0: retries and fallback are decided by the AI service, never silently here.
    client = new OpenAI({ apiKey: key, maxRetries: 0, baseURL: process.env.OPENAI_BASE_URL || undefined });
    clientKey = key;
  }
  return client;
}

/** Reasoning models (gpt-5*, o*) take a reasoning effort; others reject the parameter. */
const isReasoningModel = (m: string) => /^(gpt-5|gpt-6|o\d)/.test(m);
const EFFORT = { low: "minimal", medium: "low", high: "medium" } as const;

function classify(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  if (e instanceof OpenAI.APIError) {
    const code = String(e.code ?? "");
    const detail = redact(`${e.status ?? ""} ${code} ${e.message}`);
    if (e instanceof OpenAI.AuthenticationError || e instanceof OpenAI.PermissionDeniedError) return new ProviderError("openai", "auth", detail, e.status);
    if (e instanceof OpenAI.RateLimitError) {
      // 429 is used both for "slow down" and for "no credits / quota exhausted".
      const quota = /insufficient_quota|credit|billing|quota/i.test(`${code} ${e.message}`);
      return new ProviderError("openai", quota ? "quota" : "rate_limit", detail, 429);
    }
    if (e instanceof OpenAI.NotFoundError) return new ProviderError("openai", "model_unavailable", detail, 404);
    if (e instanceof OpenAI.BadRequestError) {
      if (/context_length|too long|maximum context/i.test(`${code} ${e.message}`)) return new ProviderError("openai", "too_long", detail, 400);
      if (/model/i.test(code) && /not (found|exist|supported)/i.test(e.message)) return new ProviderError("openai", "model_unavailable", detail, 400);
      return new ProviderError("openai", "bad_request", detail, 400);
    }
    if (e instanceof OpenAI.APIConnectionTimeoutError) return new ProviderError("openai", "timeout", detail);
    if (e instanceof OpenAI.APIConnectionError) return new ProviderError("openai", "unavailable", detail);
    if ((e.status ?? 0) >= 500) return new ProviderError("openai", "unavailable", detail, e.status);
    return new ProviderError("openai", "bad_request", detail, e.status);
  }
  if (e instanceof LengthFinishReasonError) return new ProviderError("openai", "too_long", "length");
  if (e instanceof ContentFilterFinishReasonError) return new ProviderError("openai", "refusal", "content_filter");
  if (e instanceof SyntaxError) return new ProviderError("openai", "malformed", "invalid JSON");
  // The SDK validates parsed output with the zod schema; a mismatch is a malformed response.
  if ((e as Error)?.name === "ZodError") return new ProviderError("openai", "malformed", "schema mismatch");
  return new ProviderError("openai", "unavailable", redact(String((e as Error)?.message ?? e)));
}

export const openaiProvider: AiProvider = {
  id: "openai",
  envVar: ENV,
  configured: () => !!process.env[ENV],
  keyHint: () => (process.env[ENV] ? process.env[ENV]!.slice(-4) : null),

  async generate<T extends z.ZodType>(req: StructuredRequest<T>, model: string) {
    try {
      const r = await getClient().responses.parse(
        {
          model,
          instructions: req.system,
          input: req.prompt,
          text: { format: zodTextFormat(req.schema, req.schemaName) },
          max_output_tokens: req.maxOutputTokens,
          ...(isReasoningModel(model) ? { reasoning: { effort: EFFORT[req.effort] } } : {}),
          // Don't keep study material on OpenAI's side for later retrieval.
          store: false,
        },
        { timeout: req.timeoutMs },
      );
      if (r.status === "incomplete") {
        const reason = r.incomplete_details?.reason;
        throw new ProviderError("openai", reason === "content_filter" ? "refusal" : "too_long", reason ?? "incomplete");
      }
      const refused = r.output.some((o) => o.type === "message" && o.content.some((c) => c.type === "refusal"));
      if (refused) throw new ProviderError("openai", "refusal", "refusal");
      if (r.output_parsed == null) throw new ProviderError("openai", "malformed", "no parsed output");
      return {
        data: r.output_parsed as z.infer<T>,
        inputTokens: r.usage?.input_tokens ?? 0,
        outputTokens: r.usage?.output_tokens ?? 0,
        model: r.model ?? model,
      };
    } catch (e) {
      throw classify(e);
    }
  },

  async listModels() {
    try {
      const out: string[] = [];
      for await (const m of getClient().models.list()) out.push(m.id);
      return out.filter((id) => /^(gpt|o\d)/.test(id) && !/(audio|realtime|tts|transcribe|image|search|live|whisper)/.test(id)).sort();
    } catch (e) {
      throw classify(e);
    }
  },

  async countTokens(system, prompt, model) {
    try {
      const r = await getClient().responses.inputTokens.count({ model, instructions: system, input: prompt });
      return r.input_tokens;
    } catch (e) {
      throw classify(e);
    }
  },
};
