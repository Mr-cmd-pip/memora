import "server-only";
import { ApiError, FinishReason, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { ProviderError, redact, type AiProvider, type StructuredRequest } from "../types";

const ENV = "GOOGLE_GENERATIVE_AI_API_KEY";
let client: GoogleGenAI | null = null;
let clientKey = "";

function getClient() {
  const key = process.env[ENV];
  if (!key) throw new ProviderError("gemini", "not_configured");
  if (!client || clientKey !== key) {
    client = new GoogleGenAI({
      apiKey: key,
      // attempts: 1 = no SDK retries; the AI service decides retries and fallback.
      httpOptions: { retryOptions: { attempts: 1 }, ...(process.env.GEMINI_BASE_URL ? { baseUrl: process.env.GEMINI_BASE_URL } : {}) },
    });
    clientKey = key;
  }
  return client;
}

const THINKING = { low: ThinkingLevel.LOW, medium: ThinkingLevel.LOW, high: undefined } as const;
const REFUSAL = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.BLOCKLIST,
  FinishReason.SPII,
  FinishReason.RECITATION,
  FinishReason.IMAGE_SAFETY,
].filter(Boolean) as string[]);

function errorBody(e: ApiError) {
  try {
    const j = JSON.parse(e.message) as { error?: { status?: string; message?: string; details?: { reason?: string; violations?: { quotaId?: string }[] }[] } };
    return j.error ?? {};
  } catch {
    return { message: e.message };
  }
}

function classify(e: unknown): ProviderError {
  if (e instanceof ProviderError) return e;
  if (e instanceof ApiError) {
    const body = errorBody(e);
    const reasons = (body.details ?? []).map((d) => d.reason ?? "").join(" ");
    const quotaIds = (body.details ?? []).flatMap((d) => d.violations ?? []).map((v) => v.quotaId ?? "").join(" ");
    const detail = redact(`${e.status} ${body.status ?? ""} ${reasons} ${body.message ?? ""}`);
    if (/API_KEY_INVALID|API_KEY_EXPIRED|API_KEY_SERVICE_BLOCKED|UNAUTHENTICATED/.test(`${reasons} ${body.status}`) || e.status === 401) {
      return new ProviderError("gemini", "auth", detail, e.status);
    }
    if (e.status === 403) return new ProviderError("gemini", "auth", detail, e.status);
    if (e.status === 429) {
      // Per-day quotas (or billing) mean "exhausted"; per-minute ones mean "slow down".
      const exhausted = /PerDay|per day|billing|exceeded your current quota/i.test(`${quotaIds} ${body.message}`);
      return new ProviderError("gemini", exhausted ? "quota" : "rate_limit", detail, 429);
    }
    if (e.status === 404) return new ProviderError("gemini", "model_unavailable", detail, 404);
    if (e.status === 400) {
      if (/token|too long|exceeds/i.test(body.message ?? "")) return new ProviderError("gemini", "too_long", detail, 400);
      return new ProviderError("gemini", "bad_request", detail, 400);
    }
    if (e.status === 408 || e.status === 504) return new ProviderError("gemini", "timeout", detail, e.status);
    return new ProviderError("gemini", "unavailable", detail, e.status);
  }
  const msg = String((e as Error)?.message ?? e);
  if (/abort|timed? ?out/i.test(msg) || (e as Error)?.name === "AbortError") return new ProviderError("gemini", "timeout", redact(msg));
  return new ProviderError("gemini", "unavailable", redact(msg));
}

export const geminiProvider: AiProvider = {
  id: "gemini",
  envVar: ENV,
  configured: () => !!process.env[ENV],
  keyHint: () => (process.env[ENV] ? process.env[ENV]!.slice(-4) : null),

  async generate<T extends z.ZodType>(req: StructuredRequest<T>, model: string) {
    try {
      const level = THINKING[req.effort];
      const r = await getClient().models.generateContent({
        model,
        contents: req.images?.length
          ? [{ role: "user", parts: [...req.images.map((i) => ({ inlineData: { mimeType: i.mime, data: i.data } })), { text: req.prompt }] }]
          : req.prompt,
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(req.schema),
          maxOutputTokens: req.maxOutputTokens,
          ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}),
          httpOptions: { timeout: req.timeoutMs },
        },
      });
      if (r.promptFeedback?.blockReason) throw new ProviderError("gemini", "refusal", `blocked: ${r.promptFeedback.blockReason}`);
      const finish = r.candidates?.[0]?.finishReason;
      if (finish && REFUSAL.has(finish)) throw new ProviderError("gemini", "refusal", finish);
      if (finish === FinishReason.MAX_TOKENS) throw new ProviderError("gemini", "too_long", "MAX_TOKENS");
      let json: unknown;
      try {
        json = JSON.parse(r.text ?? "");
      } catch {
        throw new ProviderError("gemini", "malformed", "invalid JSON");
      }
      const parsed = req.schema.safeParse(json);
      if (!parsed.success) throw new ProviderError("gemini", "malformed", "schema mismatch");
      const u = r.usageMetadata;
      return {
        data: parsed.data as z.infer<T>,
        inputTokens: u?.promptTokenCount ?? 0,
        // Thinking tokens are billed as output.
        outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
        model: r.modelVersion ?? model,
      };
    } catch (e) {
      throw classify(e);
    }
  },

  async listModels() {
    try {
      const out: string[] = [];
      const pager = await getClient().models.list({ config: { pageSize: 200 } });
      for await (const m of pager) {
        if (m.supportedActions?.includes("generateContent") && m.name) out.push(m.name.replace(/^models\//, ""));
      }
      return out.filter((id) => /^gemini/.test(id) && !/(tts|image|embedding|audio|live|robotics|computer-use|transcribe)/.test(id)).sort();
    } catch (e) {
      throw classify(e);
    }
  },

  async countTokens(system, prompt, model) {
    try {
      const r = await getClient().models.countTokens({ model, contents: `${system}\n\n${prompt}` });
      return r.totalTokens ?? 0;
    } catch (e) {
      throw classify(e);
    }
  },
};
