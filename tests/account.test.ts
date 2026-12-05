import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";

/* Data export and account deletion against a throwaway database. */

type U = { id: string; username: string; name: string; email: string; emailVerifiedAt: Date | null };
let me: U | null = null;
let sessionDestroyed = false;

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => me,
  requireUser: async () => {
    if (!me) throw new Error("not signed in");
    return me;
  },
  verifyPassword: (p: string, h: string) => bcrypt.compare(p, h),
  hashPassword: (p: string) => bcrypt.hash(p, 4),
  revokeOtherSessions: async () => {},
  destroySession: async () => void (sessionDestroyed = true),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.20" }), cookies: async () => new Map() }));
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
let profile: typeof import("@/actions/profile");
let exportData: typeof import("@/lib/account-export");
let alice: U;
let bob: U;
const PASSWORD = "correct horse battery";

beforeAll(async () => {
  rmSync("prisma/test-account.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-account.db" }, stdio: "ignore" });
  process.env.DATABASE_URL = "file:./test-account.db";
  db = (await import("@/lib/db")).db;
  profile = await import("@/actions/profile");
  exportData = await import("@/lib/account-export");

  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  const mk = (n: string) =>
    db.user.create({
      data: { email: `${n}@example.com`, username: `acc${n}${Date.now()}`, name: n, passwordHash, emailVerifiedAt: new Date() },
      select: { id: true, username: true, name: true, email: true, emailVerifiedAt: true },
    });
  alice = await mk("alice");
  bob = await mk("bob");

  await db.note.create({ data: { userId: alice.id, title: "Alice note", isDraft: false, content: "alice body", excerpt: "alice body" } });
  const aliceDeck = await db.deck.create({
    data: { userId: alice.id, title: "Alice deck", visibility: "PUBLIC", cards: { create: [{ question: "Q", answer: "A", position: 0 }] } },
  });
  await db.note.create({ data: { userId: bob.id, title: "Bob note", isDraft: false, content: "bob body", excerpt: "bob body" } });
  // Bob copied Alice's public deck: his copy keeps attribution to her.
  await db.deck.create({
    data: { userId: bob.id, title: "Alice deck", sourceDeckId: aliceDeck.id, sourceAuthorId: alice.id, sourceAuthorName: "alice", sourceTitle: "Alice deck" },
  });
  await db.session.create({ data: { id: "s-alice", userId: alice.id, expiresAt: new Date(Date.now() + 1e9) } });
}, 60_000);
afterAll(() => rmSync("prisma/test-account.db", { force: true }));

describe("account export", () => {
  it("contains the user's own data and nothing from other users", async () => {
    const data = await exportData.buildAccountExport(alice.id);
    expect(data.profile?.email).toBe("alice@example.com");
    expect(data.notes.map((n) => n.title)).toEqual(["Alice note"]);
    expect(data.decks.map((d) => d.title)).toEqual(["Alice deck"]);
    expect(data.decks[0]!.cards).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain("Bob note");
  });
  it("never includes password hashes, sessions, tokens or avatar bytes", async () => {
    const text = JSON.stringify(await exportData.buildAccountExport(alice.id));
    expect(text).not.toContain("passwordHash");
    expect(text).not.toContain("$2"); // a bcrypt hash
    expect(text).not.toContain("s-alice");
    expect(text).not.toContain('"avatar"');
  });
});

describe("account deletion", () => {
  it("needs the confirmation word and the right password", async () => {
    me = alice;
    const noWord = new FormData();
    noWord.set("password", PASSWORD);
    expect((await profile.deleteAccount({}, noWord)).fieldErrors?.confirm).toBeTruthy();
    const wrong = new FormData();
    wrong.set("password", "not the password");
    wrong.set("confirm", "DELETE");
    expect((await profile.deleteAccount({}, wrong)).fieldErrors?.password).toBeTruthy();
    expect(await db.user.count({ where: { id: alice.id } })).toBe(1);
    expect(sessionDestroyed).toBe(false);
  });
  it("deletes the account and its data, keeps other users' data, and anonymises copies", async () => {
    me = alice;
    const form = new FormData();
    form.set("password", PASSWORD);
    form.set("confirm", "DELETE");
    await expect(profile.deleteAccount({}, form)).rejects.toThrow("REDIRECT:/login?account=deleted");
    expect(sessionDestroyed).toBe(true);

    expect(await db.user.count({ where: { id: alice.id } })).toBe(0);
    expect(await db.note.count({ where: { userId: alice.id } })).toBe(0);
    expect(await db.deck.count({ where: { userId: alice.id } })).toBe(0);
    expect(await db.session.count({ where: { userId: alice.id } })).toBe(0);

    // Bob is untouched, and his copy keeps its credit line without Alice's name.
    expect(await db.user.count({ where: { id: bob.id } })).toBe(1);
    expect(await db.note.count({ where: { userId: bob.id } })).toBe(1);
    const copy = await db.deck.findFirstOrThrow({ where: { userId: bob.id } });
    expect(copy.sourceAuthorName).toBe("a deleted account");
    expect(copy.sourceAuthorId).toBeNull();
  });
});
