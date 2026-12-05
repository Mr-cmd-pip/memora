import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/*
 * Cross-user isolation. User A owns a private note, deck, folder, document, summary and review log.
 * Every loader and action is then called as user B, who must get "not found" (or nothing) and must
 * leave A's data untouched. Run against a throwaway SQLite database, never dev.db.
 */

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
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));

let db: typeof import("@/lib/db").db;
let notes: typeof import("@/actions/notes");
let decks: typeof import("@/actions/decks");
let review: typeof import("@/actions/review");
let community: typeof import("@/actions/community");
let ai: typeof import("@/actions/ai");
let sources: typeof import("@/lib/ai-sources");

let a: U;
let b: U;
let noteId: string;
let deckId: string;
let cardId: string;
let folderId: string;
let documentId: string;
let summaryId: string;
let logId: string;

const asB = () => void (me = b);

beforeAll(async () => {
  rmSync("prisma/test-isolation.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-isolation.db" }, stdio: "ignore" });
  process.env.DATABASE_URL = "file:./test-isolation.db";
  db = (await import("@/lib/db")).db;
  notes = await import("@/actions/notes");
  decks = await import("@/actions/decks");
  review = await import("@/actions/review");
  community = await import("@/actions/community");
  ai = await import("@/actions/ai");
  sources = await import("@/lib/ai-sources");

  const mk = (n: string) =>
    db.user.create({
      data: { email: `${n}@example.com`, username: `iso${n}${Date.now()}`, name: n, passwordHash: "x", emailVerifiedAt: new Date() },
      select: { id: true, username: true, name: true, email: true, emailVerifiedAt: true },
    });
  a = await mk("alice");
  b = await mk("bob");

  const folder = await db.folder.create({ data: { userId: a.id, name: "Secret folder" } });
  folderId = folder.id;
  const note = await db.note.create({
    data: { userId: a.id, title: "A private note", visibility: "PRIVATE", isDraft: false, content: "top secret body", excerpt: "top secret body", folderId },
  });
  noteId = note.id;
  const deck = await db.deck.create({
    data: { userId: a.id, title: "A private deck", visibility: "PRIVATE", cards: { create: [{ question: "Q", answer: "A", position: 0 }] } },
    include: { cards: true },
  });
  deckId = deck.id;
  cardId = deck.cards[0]!.id;
  const doc = await db.document.create({
    data: { userId: a.id, filename: "secret.pdf", mimeType: "application/pdf", sizeBytes: 10, pageCount: 1, charCount: 11, pages: JSON.stringify(["secret text"]) },
  });
  documentId = doc.id;
  const sum = await db.noteSummary.create({ data: { userId: a.id, sourceTitle: "A summary", summary: "secret summary", documentId } });
  summaryId = sum.id;
  const when = new Date();
  await db.cardSchedule.create({ data: { userId: a.id, cardId, lastReviewedAt: when, reviewCount: 1 } });
  const log = await db.reviewLog.create({
    data: {
      userId: a.id,
      cardId,
      rating: 3,
      correct: true,
      mode: "flashcard",
      intervalDays: 1,
      reviewedAt: when,
      previous: JSON.stringify(null),
    },
  });
  logId = log.id;
}, 60_000);

afterAll(() => {
  rmSync("prisma/test-isolation.db", { force: true });
});

describe("AI Studio sources", () => {
  it("lets the owner load their own private material (control)", async () => {
    expect(await sources.loadSource(a.id, { kind: "note", id: noteId })).not.toBeNull();
    expect(await sources.loadSource(a.id, { kind: "document", id: documentId })).not.toBeNull();
    expect(await sources.loadSource(a.id, { kind: "summary", id: summaryId })).not.toBeNull();
  });
  it("returns nothing for another user's private note, document or summary", async () => {
    expect(await sources.loadSource(b.id, { kind: "note", id: noteId })).toBeNull();
    expect(await sources.loadSource(b.id, { kind: "document", id: documentId })).toBeNull();
    expect(await sources.loadSource(b.id, { kind: "summary", id: summaryId })).toBeNull();
  });
  it("won't delete another user's document or summary", async () => {
    asB();
    expect((await ai.deleteDocument(documentId)).ok).toBe(false);
    expect((await ai.deleteSummary(summaryId)).ok).toBe(false);
    expect(await db.document.count({ where: { id: documentId } })).toBe(1);
    expect(await db.noteSummary.count({ where: { id: summaryId } })).toBe(1);
  });
  it("won't add generated cards to another user's deck", async () => {
    asB();
    const res = await ai.saveGeneratedCards({
      cards: [{ question: "Injected?", answer: "No" }],
      target: { deckId },
      source: `note:${noteId}`,
    } as never);
    expect(res.ok).toBe(false);
    expect(await db.card.count({ where: { deckId } })).toBe(1);
  });
});

describe("notes and folders", () => {
  it("refuses every note action from another user and leaves the note alone", async () => {
    asB();
    expect((await notes.loadNote(noteId)).ok).toBe(false);
    expect((await notes.trashNote(noteId)).ok).toBe(false);
    expect((await notes.moveNote(noteId, null)).ok).toBe(false);
    expect((await notes.duplicateNote(noteId)).ok).toBe(false);
    expect((await notes.deleteNoteForever(noteId)).ok).toBe(false);
    const edited = await notes.saveNote(noteId, { title: "Hijacked", description: "", subject: "", category: "", content: "pwned", tags: [] });
    expect(edited.ok).toBe(false);
    await notes.setPinned(noteId, true).catch(() => {});
    await notes.setFavorite(noteId, true).catch(() => {});
    const n = await db.note.findUniqueOrThrow({ where: { id: noteId } });
    expect(n).toMatchObject({ title: "A private note", content: "top secret body", deletedAt: null, pinnedAt: null, favoritedAt: null, folderId });
    expect(await db.note.count({ where: { userId: b.id } })).toBe(0);
  });
  it("can't restore another user's trashed note", async () => {
    await db.note.update({ where: { id: noteId }, data: { deletedAt: new Date() } });
    asB();
    expect((await notes.restoreNote(noteId)).ok).toBe(false);
    expect((await db.note.findUniqueOrThrow({ where: { id: noteId } })).deletedAt).not.toBeNull();
    await db.note.update({ where: { id: noteId }, data: { deletedAt: null } });
  });
  it("refuses folder changes from another user", async () => {
    asB();
    expect((await notes.renameFolder(folderId, "Hacked")).ok).toBe(false);
    expect((await notes.moveFolder(folderId, null)).ok).toBe(false);
    expect((await notes.deleteFolder(folderId)).ok).toBe(false);
    expect((await db.folder.findUniqueOrThrow({ where: { id: folderId } })).name).toBe("Secret folder");
  });
  it("can't file B's note into A's folder", async () => {
    const mine = await db.note.create({ data: { userId: b.id, title: "B note", isDraft: false, content: "x", excerpt: "x" } });
    asB();
    expect((await notes.moveNote(mine.id, folderId)).ok).toBe(false);
    expect((await db.note.findUniqueOrThrow({ where: { id: mine.id } })).folderId).toBeNull();
  });
});

describe("decks, studying and sharing", () => {
  it("refuses deck edits and deletion from another user", async () => {
    asB();
    const edit = await decks.saveDeck(deckId, { title: "Hijacked", description: "", subject: "", category: "", tags: [], cards: [{ question: "x", answer: "y" }] });
    expect(edit.ok).toBe(false);
    expect((await decks.deleteDeck(deckId)).ok).toBe(false);
    const d = await db.deck.findUniqueOrThrow({ where: { id: deckId }, include: { cards: true } });
    expect(d.title).toBe("A private deck");
    expect(d.cards).toHaveLength(1);
  });
  it("won't rate another user's private card, or undo their rating", async () => {
    asB();
    expect((await review.rateCard({ cardId, rating: 3, mode: "flashcard" } as never)).ok).toBe(false);
    expect((await review.undoRating(logId)).ok).toBe(false);
    expect(await db.reviewLog.count({ where: { userId: b.id } })).toBe(0);
    expect(await db.reviewLog.count({ where: { id: logId } })).toBe(1);
  });
  it("won't record a study session against another user's private deck", async () => {
    asB();
    const res = await decks.recordStudySession({ deckId, durationSec: 5, results: [{ cardId, known: true }] });
    expect(res.ok).toBe(false);
    expect(await db.studySession.count({ where: { userId: b.id } })).toBe(0);
  });
  it("won't change visibility of another user's note or deck", async () => {
    asB();
    expect((await community.setVisibility("note", noteId, "PUBLIC")).ok).toBe(false);
    expect((await community.setVisibility("deck", deckId, "PUBLIC")).ok).toBe(false);
    expect((await db.note.findUniqueOrThrow({ where: { id: noteId } })).visibility).toBe("PRIVATE");
    expect((await db.deck.findUniqueOrThrow({ where: { id: deckId } })).visibility).toBe("PRIVATE");
  });
  it("treats private items as nonexistent for saving, rating, reporting and copying", async () => {
    asB();
    expect((await community.toggleSave("note", noteId)).ok).toBe(false);
    expect((await community.toggleSave("deck", deckId)).ok).toBe(false);
    expect((await community.rateContent("deck", deckId, 5)).ok).toBe(false);
    expect((await community.reportContent({ kind: "note", id: noteId, reason: "spam", details: "" })).ok).toBe(false);
    expect((await community.duplicateDeck(deckId)).ok).toBe(false);
    expect(await db.deck.count({ where: { userId: b.id } })).toBe(0);
  });
});
