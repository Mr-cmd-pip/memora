import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import http from "node:http";
import { rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/*
 * Reading a photo with AI is cached per student, keyed on the photo itself. A different photo with the same
 * prompt must never get another photo's transcription, and the same photo must not be paid for twice.
 * A local HTTP server plays Gemini and answers according to which image it was sent.
 */

let server: http.Server;
let requests = 0;
let db: typeof import("@/lib/db").db;
let scanServer: typeof import("@/lib/scan/server");
let userId: string;

const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      requests++;
      const body = JSON.parse(raw) as { contents: { parts: { inlineData?: { data: string } }[] }[] };
      const data = body.contents[0]!.parts.find((p) => p.inlineData)?.inlineData?.data ?? "";
      const tag = createHash("sha256").update(data).digest("hex").slice(0, 8);
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify({ text: `transcription of ${tag}`, uncertain: [], readable: true }) }] }, finishReason: "STOP" }],
          usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 5 },
          modelVersion: "m",
        }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  rmSync("prisma/test-scan-ai.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-scan-ai.db" }, stdio: "ignore" });
  process.env.DATABASE_URL = "file:./test-scan-ai.db";
  db = (await import("@/lib/db")).db;
  scanServer = await import("@/lib/scan/server");
  userId = (await db.user.create({ data: { email: "ai@example.com", username: `ai${Date.now()}`, name: "AI", passwordHash: "x", emailVerifiedAt: new Date() } })).id;
}, 60_000);

afterAll(() => {
  server.close();
  rmSync("prisma/test-scan-ai.db", { force: true });
});

describe("AI page reads are cached per photo", () => {
  it("gives each different photo its own transcription", async () => {
    const a = await scanServer.readPageAi(userId, jpeg(1));
    const b = await scanServer.readPageAi(userId, jpeg(2));
    expect(a.text).toMatch(/^transcription of [0-9a-f]{8}$/);
    expect(b.text).toMatch(/^transcription of [0-9a-f]{8}$/);
    expect(a.text).not.toBe(b.text);
    expect(requests).toBe(2);
  });

  it("doesn't pay for the same photo twice", async () => {
    const before = requests;
    const again = await scanServer.readPageAi(userId, jpeg(1));
    expect(requests).toBe(before);
    expect(again.cached).toBe(true);
    expect(again.text).toBe((await scanServer.readPageAi(userId, jpeg(1))).text);
  });

  it("never serves one student's cached reading to another", async () => {
    const other = (await db.user.create({ data: { email: "ai2@example.com", username: `ai2${Date.now()}`, name: "AI2", passwordHash: "x", emailVerifiedAt: new Date() } })).id;
    const before = requests;
    const r = await scanServer.readPageAi(other, jpeg(1));
    expect(requests).toBe(before + 1);
    expect(r.cached).toBe(false);
  });

  it("counts a photo toward the token estimate used for the allowance check", async () => {
    const { IMAGE_TOKENS } = await import("@/lib/ai/service");
    expect(IMAGE_TOKENS).toBeGreaterThan(250);
  });
});
