import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/*
 * A local stand-in for the OpenAI Responses API and the Gemini generateContent API, used to
 * simulate failures (quota, outages, bad keys, malformed output) without real requests.
 * Response shapes mirror what the real APIs returned in manual probes (see README).
 */

export type Behavior =
  | { type: "ok"; json: unknown; inputTokens?: number; outputTokens?: number }
  | { type: "raw"; text: string }
  | { type: "status"; status: number; body: unknown }
  | { type: "truncated"; text: string }
  | { type: "refusal" };

export type FakeProviders = {
  url: string;
  queue: { openai: Behavior[]; gemini: Behavior[]; anthropic: Behavior[] };
  calls: { openai: number; gemini: number; anthropic: number; paths: string[] };
  close(): Promise<void>;
};

const openaiBody = (text: string, status: "completed" | "incomplete" = "completed", inTok = 50, outTok = 40) => ({
  id: "resp_test",
  object: "response",
  created_at: Math.floor(Date.now() / 1000),
  model: "gpt-test",
  status,
  incomplete_details: status === "incomplete" ? { reason: "max_output_tokens" } : null,
  output: [
    {
      type: "message",
      id: "msg_test",
      role: "assistant",
      status,
      content: [{ type: "output_text", text, annotations: [] }],
    },
  ],
  usage: { input_tokens: inTok, output_tokens: outTok, total_tokens: inTok + outTok, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } },
});

const geminiBody = (text: string, finishReason = "STOP", inTok = 61, outTok = 104) => ({
  candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason, index: 0 }],
  usageMetadata: { promptTokenCount: inTok, candidatesTokenCount: outTok, totalTokenCount: inTok + outTok },
  modelVersion: "gemini-test",
});

export async function startFakeProviders(): Promise<FakeProviders> {
  const queue = { openai: [] as Behavior[], gemini: [] as Behavior[], anthropic: [] as Behavior[] };
  const calls = { openai: 0, gemini: 0, anthropic: 0, paths: [] as string[] };

  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = req.url ?? "";
      calls.paths.push(`${req.method} ${url.split("?")[0]}`);
      const isGemini = url.includes(":generateContent");
      const isOpenAi = url.endsWith("/responses");
      const isAnthropic = url.split("?")[0]!.endsWith("/v1/messages");
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (!isGemini && !isOpenAi && !isAnthropic) return send(404, { error: { message: "not found" } });
      const which = isGemini ? "gemini" : isAnthropic ? "anthropic" : "openai";
      calls[which]++;
      const b = queue[which].shift();
      if (!b) return send(500, { error: { message: "no behavior queued", code: 500, status: "INTERNAL" } });
      if (isAnthropic) {
        if (b.type === "status") return send(b.status, b.body);
        const text = b.type === "ok" ? JSON.stringify(b.json) : b.type === "refusal" ? "" : b.text;
        const stop = b.type === "refusal" ? "refusal" : b.type === "truncated" ? "max_tokens" : "end_turn";
        return send(200, {
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: "claude-test",
          content: text ? [{ type: "text", text }] : [],
          stop_reason: stop,
          stop_sequence: null,
          usage: { input_tokens: 70, output_tokens: 60 },
        });
      }
      switch (b.type) {
        case "ok": {
          const text = JSON.stringify(b.json);
          return send(200, isGemini ? geminiBody(text, "STOP", b.inputTokens, b.outputTokens) : openaiBody(text, "completed", b.inputTokens, b.outputTokens));
        }
        case "raw":
          return send(200, isGemini ? geminiBody(b.text) : openaiBody(b.text));
        case "truncated":
          return send(200, isGemini ? geminiBody(b.text, "MAX_TOKENS") : openaiBody(b.text, "incomplete"));
        case "refusal":
          if (isGemini) return send(200, { candidates: [{ content: { role: "model", parts: [] }, finishReason: "SAFETY" }], usageMetadata: { promptTokenCount: 10 } });
          return send(200, {
            ...openaiBody(""),
            output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "refusal", refusal: "I can't help with that." }] }],
          });
        case "status":
          return send(b.status, b.body);
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    queue,
    calls,
    close: () => new Promise((r) => server.close(() => r())),
  };
}

/* Error bodies as the real APIs return them. */
export const ERRORS = {
  openaiNoCredits: { status: 429, body: { error: { message: "You have no credits remaining.", type: "insufficient_quota", code: "credit_balance_exhausted" } } },
  openaiRateLimit: { status: 429, body: { error: { message: "Rate limit reached for requests", type: "requests", code: "rate_limit_exceeded" } } },
  openaiBadKey: { status: 401, body: { error: { message: "Incorrect API key provided.", type: "invalid_request_error", code: "invalid_api_key" } } },
  openaiOutage: { status: 503, body: { error: { message: "The server is overloaded.", type: "server_error", code: null } } },
  openaiBadRequest: { status: 400, body: { error: { message: "Invalid schema for response_format.", type: "invalid_request_error", code: "invalid_request" } } },
  geminiOutage: { status: 503, body: { error: { code: 503, message: "This model is currently experiencing high demand.", status: "UNAVAILABLE" } } },
  geminiBadKey: {
    status: 400,
    body: { error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "API_KEY_INVALID" }] } },
  },
  geminiDailyQuota: {
    status: 429,
    body: { error: { code: 429, message: "You exceeded your current quota.", status: "RESOURCE_EXHAUSTED", details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } },
  },
  geminiModelGone: { status: 404, body: { error: { code: 404, message: "This model models/gemini-old is no longer available to new users.", status: "NOT_FOUND" } } },
} as const;
