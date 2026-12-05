import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/* Anonymous view counting: one view per visitor per day, a salted key, and no trust in a forged header. */

let forwarded = "198.51.100.1";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": forwarded, "user-agent": "TestBrowser/1.0" }), cookies: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

let db: typeof import("@/lib/db").db;
let community: typeof import("@/lib/community");
let noteId: string;
let ownerId: string;

beforeAll(async () => {
  rmSync("prisma/test-views.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-views.db" }, stdio: "ignore" });
  process.env.DATABASE_URL = "file:./test-views.db";
  db = (await import("@/lib/db")).db;
  community = await import("@/lib/community");
  const owner = await db.user.create({ data: { email: "o@example.com", username: "viewsowner", name: "O", passwordHash: "x" } });
  ownerId = owner.id;
  noteId = (await db.note.create({ data: { userId: owner.id, title: "Public", visibility: "PUBLIC", isDraft: false, content: "x", excerpt: "x" } })).id;
}, 60_000);
afterAll(() => rmSync("prisma/test-views.db", { force: true }));

const views = () => db.noteView.findMany({ where: { noteId } });

describe("recordView", () => {
  it("counts a visitor once a day, however often they reload", async () => {
    forwarded = "198.51.100.1";
    await community.recordView("note", noteId, ownerId);
    await community.recordView("note", noteId, ownerId);
    expect(await views()).toHaveLength(1);
  });
  it("doesn't let a forged left-most X-Forwarded-For entry make a new visitor", async () => {
    forwarded = "6.6.6.6, 198.51.100.1"; // the right-most address is the one the proxy saw
    await community.recordView("note", noteId, ownerId);
    expect(await views()).toHaveLength(1);
  });
  it("counts a different address as a different visitor", async () => {
    forwarded = "198.51.100.2";
    await community.recordView("note", noteId, ownerId);
    expect(await views()).toHaveLength(2);
  });
  it("stores a salted key, so an address can't be recovered by trying addresses", async () => {
    const keys = (await views()).map((v) => v.viewerKey);
    const unsalted = "a:" + createHash("sha256").update("198.51.100.1|TestBrowser/1.0").digest("hex").slice(0, 32);
    expect(keys).not.toContain(unsalted);
    expect(keys.every((k) => /^a:[0-9a-f]{32}$/.test(k))).toBe(true);
    expect(await db.aiSetting.count({ where: { key: "analytics.view-salt" } })).toBe(1);
  });
  it("doesn't count the owner's own views", async () => {
    await community.recordView("note", noteId, ownerId, ownerId);
    expect(await views()).toHaveLength(2);
  });
});
