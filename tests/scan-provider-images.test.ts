import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

/*
 * The photo has to reach the model as an inline image part, ahead of the prompt, for both providers.
 * A local HTTP server stands in for each provider's API and records what the real SDKs send.
 */

type Seen = { url: string; body: Record<string, unknown> };
const seen: Seen[] = [];
let server: http.Server;
let base = "";

const schema = z.object({ text: z.string() });
const reply = JSON.stringify({ text: "ok" });

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.push({ url: req.url ?? "", body: JSON.parse(raw || "{}") });
      res.setHeader("content-type", "application/json");
      if (req.url?.includes("generateContent")) {
        res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: reply }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2 }, modelVersion: "m" }));
      } else {
        res.end(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "claude-test", content: [{ type: "text", text: reply }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 2 } }));
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
  process.env.GEMINI_BASE_URL = base;
  process.env.ANTHROPIC_API_KEY = "test-key";
  process.env.ANTHROPIC_BASE_URL = base;
});
afterAll(() => server.close());

const image = { mime: "image/jpeg" as const, data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64") };
const req = { system: "sys", prompt: "Transcribe the page", schema, schemaName: "t", maxOutputTokens: 100, effort: "low" as const, timeoutMs: 5000 };

describe("photos are sent to the model as inline images", () => {
  it("Gemini: an inlineData part before the text", async () => {
    const { geminiProvider } = await import("@/lib/ai/providers/gemini");
    const out = await geminiProvider.generate({ ...req, images: [image] }, "gemini-test");
    expect(out.data).toEqual({ text: "ok" });
    const parts = (seen.at(-1)!.body.contents as { parts: Record<string, unknown>[] }[])[0]!.parts;
    expect(parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: image.data } });
    expect(parts[1]).toEqual({ text: "Transcribe the page" });
  });

  it("Gemini: no images means a plain text prompt, as before", async () => {
    const { geminiProvider } = await import("@/lib/ai/providers/gemini");
    await geminiProvider.generate(req, "gemini-test");
    const contents = seen.at(-1)!.body.contents as { parts?: { inlineData?: unknown }[] }[];
    expect(JSON.stringify(contents)).not.toContain("inlineData");
  });

  it("Claude: an image block before the text", async () => {
    const { anthropicProvider } = await import("@/lib/ai/providers/anthropic");
    const out = await anthropicProvider.generate({ ...req, images: [image] }, "claude-test");
    expect(out.data).toEqual({ text: "ok" });
    const content = (seen.at(-1)!.body.messages as { content: unknown[] }[])[0]!.content;
    expect(content[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image.data } });
    expect(content[1]).toEqual({ type: "text", text: "Transcribe the page" });
  });

  it("Claude: no images keeps the prompt a plain string", async () => {
    const { anthropicProvider } = await import("@/lib/ai/providers/anthropic");
    await anthropicProvider.generate(req, "claude-test");
    expect((seen.at(-1)!.body.messages as { content: unknown }[])[0]!.content).toBe("Transcribe the page");
  });
});
