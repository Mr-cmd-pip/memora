import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/* Saving a scan: documents (deduplicated, private) and notes (one or separate). Throwaway database. */

type U = { id: string; username: string; name: string; email: string; emailVerifiedAt: Date | null };
let me: U | null = null;
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => me,
  requireUser: async () => {
    if (!me) throw new Error("not signed in");
    return me;
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }), cookies: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

let db: typeof import("@/lib/db").db;
let scan: typeof import("@/actions/scan");
let sources: typeof import("@/lib/ai-sources");
let a: U;
let b: U;

beforeAll(async () => {
  rmSync("prisma/test-scan.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-scan.db" }, stdio: "ignore" });
  process.env.DATABASE_URL = "file:./test-scan.db";
  db = (await import("@/lib/db")).db;
  scan = await import("@/actions/scan");
  sources = await import("@/lib/ai-sources");
  const mk = (n: string) =>
    db.user.create({ data: { email: `${n}@example.com`, username: `scan${n}${Date.now()}`, name: n, passwordHash: "x", emailVerifiedAt: new Date() }, select: { id: true, username: true, name: true, email: true, emailVerifiedAt: true } });
  a = await mk("alice");
  b = await mk("bob");
}, 60_000);
afterAll(() => rmSync("prisma/test-scan.db", { force: true }));

describe("saveScanDocument", () => {
  it("keeps the text one page per photo, privately, ready for AI Studio", async () => {
    me = a;
    const res = await scan.saveScanDocument({ title: "Bio notes", pages: ["Cells have membranes.", "Mitochondria make ATP."] });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const doc = await db.document.findUniqueOrThrow({ where: { id: res.data.id } });
    expect(doc).toMatchObject({ userId: a.id, filename: "Bio notes", pageCount: 2, ocr: true, format: "scan" });
    expect(JSON.parse(doc.pages)).toEqual(["Cells have membranes.", "Mitochondria make ATP."]);
    expect(JSON.parse(doc.chunks)).toEqual(["Page 1", "Page 2"]);
    const src = await sources.loadSource(a.id, { kind: "document", id: doc.id });
    expect(src?.unit).toBe("page");
  });

  it("recognises the same scan saved again instead of storing a copy", async () => {
    me = a;
    const again = await scan.saveScanDocument({ title: "Same again", pages: ["Cells have membranes.", "Mitochondria make ATP."] });
    expect(again.ok && again.data.duplicate).toBe(true);
    expect(await db.document.count({ where: { userId: a.id } })).toBe(1);
  });

  it("keeps a scan private: another student can't load it", async () => {
    const doc = await db.document.findFirstOrThrow({ where: { userId: a.id } });
    expect(await sources.loadSource(b.id, { kind: "document", id: doc.id })).toBeNull();
  });

  it("rejects empty, blank, oversized and over-long scans", async () => {
    me = a;
    expect((await scan.saveScanDocument({ title: "x", pages: [] })).ok).toBe(false);
    expect((await scan.saveScanDocument({ title: "x", pages: ["   ", ""] })).ok).toBe(false);
    expect((await scan.saveScanDocument({ title: "", pages: ["text"] })).ok).toBe(false);
    expect((await scan.saveScanDocument({ title: "x", pages: Array.from({ length: 21 }, (_, i) => `page ${i}`) })).ok).toBe(false);
    expect((await scan.saveScanDocument({ title: "x", pages: ["a".repeat(60_000), "b".repeat(60_000), "c".repeat(60_000), "d".repeat(30_000)] })).ok).toBe(false);
  });
});

describe("saveScanAsNotes", () => {
  it("saves the whole scan as one private note, with a heading per page", async () => {
    me = a;
    const res = await scan.saveScanAsNotes({ title: "Lecture 3", pages: ["First page text", "Second page text"], as: "one" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.ids).toHaveLength(1);
    const note = await db.note.findUniqueOrThrow({ where: { id: res.data.ids[0]! }, include: { tags: { include: { tag: true } } } });
    expect(note).toMatchObject({ userId: a.id, title: "Lecture 3", visibility: "PRIVATE", isDraft: false });
    expect(note.content).toBe("## Page 1\n\nFirst page text\n\n## Page 2\n\nSecond page text");
    expect(note.tags.map((t) => t.tag.name)).toContain("scanned");
  });

  it("a single page needs no page heading", async () => {
    me = a;
    const res = await scan.saveScanAsNotes({ title: "One page", pages: ["Only text"], as: "one" });
    if (!res.ok) throw new Error(res.error);
    expect((await db.note.findUniqueOrThrow({ where: { id: res.data.ids[0]! } })).content).toBe("Only text");
  });

  it("can save each page as its own note, skipping pages with no text", async () => {
    me = a;
    const res = await scan.saveScanAsNotes({ title: "Chapter", pages: ["One", "", "Three"], as: "separate" });
    if (!res.ok) throw new Error(res.error);
    const notes = await db.note.findMany({ where: { id: { in: res.data.ids } }, orderBy: { title: "asc" } });
    expect(notes.map((n) => n.title)).toEqual(["Chapter · Page 1", "Chapter · Page 3"]);
    expect(notes.every((n) => n.visibility === "PRIVATE" && n.userId === a.id)).toBe(true);
  });

  it("won't file into another student's folder", async () => {
    const folder = await db.folder.create({ data: { userId: b.id, name: "Bob's" } });
    me = a;
    const res = await scan.saveScanAsNotes({ title: "Sneaky", pages: ["x"], as: "one", folderId: folder.id });
    expect(res.ok).toBe(false);
  });

  it("refuses to run signed out", async () => {
    me = null;
    await expect(scan.saveScanAsNotes({ title: "x", pages: ["y"], as: "one" })).rejects.toThrow();
    await expect(scan.saveScanDocument({ title: "x", pages: ["y"] })).rejects.toThrow();
    await expect(scan.formatScan({ title: "x", text: "y".repeat(100), mode: "clean" })).rejects.toThrow();
  });
});

describe("formatScan input checks", () => {
  it("rejects a bad mode and text over the scan limit before any AI request", async () => {
    me = a;
    expect((await scan.formatScan({ title: "x", text: "hello", mode: "flashcards" as never })).ok).toBe(false);
    expect((await scan.formatScan({ title: "x", text: "a".repeat(200_001), mode: "clean" })).ok).toBe(false);
    expect((await scan.formatScan({ title: "", text: "hello world", mode: "clean" })).ok).toBe(false);
  });
});
