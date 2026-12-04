import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MIN_RATINGS_FOR_RANKING, ratingAverage, ratingColumns } from "@/lib/ratings";

/*
 * Community visibility, ratings, discovery and moderation against a throwaway SQLite database
 * (prisma/test-community.db, never dev.db). Signing in is simulated by mocking the session.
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
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }), cookies: async () => new Map() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

let db: typeof import("@/lib/db").db;
let explore: typeof import("@/lib/explore");
let community: typeof import("@/lib/community");
let actions: typeof import("@/actions/community");
let exploreActions: typeof import("@/actions/explore");
let moderation: typeof import("@/actions/moderation");
let profile: typeof import("@/lib/profile");

let n = 0;
const makeUser = async (name = "Pat", verified = true): Promise<U> =>
  db.user.create({
    data: { email: `p${n}@example.com`, username: `user${Date.now()}${n++}`, name, passwordHash: "x", emailVerifiedAt: verified ? new Date() : null },
    select: { id: true, username: true, name: true, email: true, emailVerifiedAt: true },
  });
const makeDeck = (userId: string, title: string, visibility = "PUBLIC", extra: Record<string, unknown> = {}) =>
  db.deck.create({
    data: {
      userId,
      title,
      visibility,
      publishedAt: visibility === "PUBLIC" ? new Date() : null,
      cards: { create: [{ question: `${title} Q`, answer: `${title} A`, position: 0 }] },
      ...extra,
    },
  });
const makeNote = (userId: string, title: string, visibility = "PUBLIC", extra: Record<string, unknown> = {}) =>
  db.note.create({
    data: { userId, title, visibility, isDraft: false, content: `${title} body`, excerpt: `${title} body`, publishedAt: new Date(), ...extra },
  });

beforeAll(async () => {
  rmSync("prisma/test-community.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-community.db" }, stdio: "ignore" });
  process.env.DATABASE_URL = "file:./test-community.db";
  db = (await import("@/lib/db")).db;
  explore = await import("@/lib/explore");
  community = await import("@/lib/community");
  actions = await import("@/actions/community");
  exploreActions = await import("@/actions/explore");
  moderation = await import("@/actions/moderation");
  profile = await import("@/lib/profile");
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  rmSync("prisma/test-community.db", { force: true });
});

beforeEach(async () => {
  me = null;
  // Each test starts from an empty community.
  await db.report.deleteMany();
  await db.deck.deleteMany();
  await db.note.deleteMany();
  await db.tag.deleteMany();
  await db.user.deleteMany();
});

describe("rating maths", () => {
  it("damps averages with few ratings, and leaves unrated items at zero", () => {
    expect(ratingColumns(0, 0)).toEqual({ ratingCount: 0, ratingSum: 0, ratingAvg: 0, ratingScore: 0 });
    const one = ratingColumns(1, 5);
    const many = ratingColumns(40, 184); // 4.6 average
    expect(one.ratingAvg).toBe(5);
    expect(many.ratingScore).toBeGreaterThan(one.ratingScore);
    expect(ratingColumns(3, 3).ratingScore).toBeGreaterThan(0); // even a poor rating sorts above unrated
    expect(ratingAverage(3, 13)).toBe(4.3);
    expect(ratingAverage(0, 0)).toBeNull();
  });
});

describe("visibility: unlisted is reachable but never listed", () => {
  it("keeps unlisted and private items out of every list, and lets anyone open unlisted ones", async () => {
    const a = await makeUser("Ada");
    const pub = await makeDeck(a.id, "Photosynthesis basics", "PUBLIC", { subject: "Biology" });
    const unl = await makeDeck(a.id, "Photosynthesis secrets", "UNLISTED", { subject: "Secret subject" });
    const priv = await makeDeck(a.id, "Photosynthesis private", "PRIVATE");
    await makeNote(a.id, "Photosynthesis unlisted note", "UNLISTED");
    // Activity on the unlisted deck mustn't push it into Trending.
    await db.deckView.create({ data: { deckId: unl.id, viewerKey: "x", day: "2026-12-01" } });

    const res = await explore.searchExplore({ q: "Photosynthesis", type: "all", sort: "recent", page: 1 });
    expect(res.items.map((i) => i.id)).toEqual([pub.id]);
    expect(res.total).toBe(1);
    expect((await explore.trending()).map((i) => i.id)).not.toContain(unl.id);
    expect(await explore.communityTotals()).toEqual({ notes: 0, decks: 1, total: 1 });
    expect((await explore.popularSubjects()).map((s) => s.subject)).toEqual(["Biology"]);
    expect((await explore.suggestions("Photo")).filter((s) => s.type === "item").map((s) => s.type === "item" && s.id)).toEqual([pub.id]);
    expect((await explore.suggestions("Secret")).length).toBe(0);
    expect((await profile.contributionStats(a.id)).decks).toBe(1);

    // Reachable by link, by anyone; private stays private.
    expect(await db.deck.findFirst({ where: community.readableDeck(unl.id) })).not.toBeNull();
    expect(await db.deck.findFirst({ where: community.readableDeck(priv.id) })).toBeNull();
    expect((await explore.preview("deck", unl.id))?.title).toBe("Photosynthesis secrets");
    expect(await explore.preview("deck", priv.id)).toBeNull();
  });

  it("lets people bookmark, rate, report and copy unlisted items, crediting the creator", async () => {
    const a = await makeUser("Ada");
    const b = await makeUser("Bo");
    const unl = await makeDeck(a.id, "Shared by link", "UNLISTED");
    me = b;
    expect((await actions.toggleSave("deck", unl.id)).ok).toBe(true);
    expect((await actions.rateContent("deck", unl.id, 4)).ok).toBe(true);
    expect((await actions.reportContent({ kind: "deck", id: unl.id, reason: "spam", details: "" })).ok).toBe(true);
    const copy = await actions.duplicateDeck(unl.id);
    expect(copy.ok).toBe(true);
    const made = await db.deck.findUniqueOrThrow({ where: { id: copy.ok ? copy.data.id : "" } });
    expect(made).toMatchObject({ userId: b.id, visibility: "PRIVATE", sourceDeckId: unl.id, sourceAuthorId: a.id, ratingCount: 0 });
    expect(made.sourceAuthorName).toContain(`@${a.username}`);
  });

  it("requires a confirmed email to share, and records publishedAt only when listed", async () => {
    const a = await makeUser("Ada", false);
    const d = await makeDeck(a.id, "Deck", "PRIVATE");
    me = a;
    expect((await actions.setVisibility("deck", d.id, "UNLISTED")).ok).toBe(false);
    me = { ...a, emailVerifiedAt: new Date() };
    expect((await actions.setVisibility("deck", d.id, "UNLISTED")).ok).toBe(true);
    const after = await db.deck.findUniqueOrThrow({ where: { id: d.id } });
    expect(after.publishedAt).toBeNull();
    // Changing who can see it isn't an edit.
    expect(after.updatedAt.getTime()).toBe(d.updatedAt.getTime());
    const pub = await actions.setVisibility("deck", d.id, "PUBLIC");
    expect(pub.ok && pub.data.publishedAt).toBeTruthy();
  });
});

describe("ratings", () => {
  it("updates the stored average, keeps the item's Updated date, and can be cleared", async () => {
    const a = await makeUser("Ada");
    const [b, c] = [await makeUser("Bo"), await makeUser("Cy")];
    const d = await makeDeck(a.id, "Cells");
    const before = (await db.deck.findUniqueOrThrow({ where: { id: d.id } })).updatedAt;

    me = b;
    await actions.rateContent("deck", d.id, 5);
    await actions.rateContent("deck", d.id, 4); // changing your rating replaces it
    me = c;
    const res = await actions.rateContent("deck", d.id, 2);
    expect(res).toMatchObject({ ok: true, data: { count: 2, average: 3, rating: 2 } });
    let row = await db.deck.findUniqueOrThrow({ where: { id: d.id } });
    expect(row).toMatchObject({ ratingCount: 2, ratingSum: 6, ratingAvg: 3 });
    expect(row.updatedAt.getTime()).toBe(before.getTime());

    expect((await actions.rateContent("deck", d.id, 0)).ok).toBe(true);
    row = await db.deck.findUniqueOrThrow({ where: { id: d.id } });
    expect(row).toMatchObject({ ratingCount: 1, ratingSum: 4, ratingAvg: 4 });
  });

  it("rejects owners, private items and out-of-range values", async () => {
    const a = await makeUser("Ada");
    const b = await makeUser("Bo");
    const pub = await makeNote(a.id, "Mine");
    const priv = await makeNote(a.id, "Hidden", "PRIVATE");
    me = a;
    expect((await actions.rateContent("note", pub.id, 5)).ok).toBe(false);
    me = b;
    expect((await actions.rateContent("note", priv.id, 5)).ok).toBe(false);
    expect((await actions.rateContent("note", pub.id, 6)).ok).toBe(false);
    expect((await actions.rateContent("note", pub.id, 2.5)).ok).toBe(false);
  });

  it("only ranks items with enough ratings in Top rated", async () => {
    const a = await makeUser("Ada");
    const few = await makeDeck(a.id, "Few", "PUBLIC", { ...ratingColumns(1, 5) });
    const enough = await makeDeck(a.id, "Enough", "PUBLIC", { ...ratingColumns(MIN_RATINGS_FOR_RANKING, 12) });
    expect((await explore.topRated()).map((i) => i.id)).toEqual([enough.id]);
    // But both appear when sorting by rating, and the minimum-rating filter uses the real average.
    const sorted = await explore.searchExplore({ type: "decks", sort: "rated", page: 1 });
    expect(sorted.items.map((i) => i.id)).toEqual([enough.id, few.id]);
    const four = await explore.searchExplore({ type: "decks", sort: "recent", minRating: 4, page: 1 });
    expect(four.items.map((i) => i.id).sort()).toEqual([few.id, enough.id].sort());
    const fourPlus = await explore.searchExplore({ type: "decks", sort: "recent", minRating: 4, page: 1, q: "Enough" });
    expect(fourPlus.items.map((i) => i.id)).toEqual([enough.id]);
  });
});

describe("Explore filters and Load more", () => {
  it("keeps the creator filter on later pages", async () => {
    const a = await makeUser("Ada");
    const b = await makeUser("Bo");
    for (let i = 0; i < explore.PAGE_SIZE + 2; i++) await makeDeck(a.id, `Ada deck ${i}`);
    await makeDeck(b.id, "Bo deck");
    const page2 = await exploreActions.loadExplorePage({ author: a.username, type: "all", sort: "recent", page: 2 });
    expect(page2.ok).toBe(true);
    if (!page2.ok) return;
    expect(page2.data.items.length).toBe(2);
    expect(page2.data.items.every((i) => i.author.id === a.id)).toBe(true);
    expect(page2.data.hasMore).toBe(false);
  });

  it("filters by how recently something was published", async () => {
    const a = await makeUser("Ada");
    const old = await makeDeck(a.id, "Old");
    await db.deck.update({ where: { id: old.id }, data: { publishedAt: new Date(Date.now() - 60 * 86_400_000) } });
    const fresh = await makeDeck(a.id, "Fresh");
    const res = await explore.searchExplore({ type: "all", sort: "recent", period: "month", page: 1 });
    expect(res.items.map((i) => i.id)).toEqual([fresh.id]);
  });

  it("marks the viewer's bookmarks in one pass", async () => {
    const a = await makeUser("Ada");
    const b = await makeUser("Bo");
    const [d1, d2] = [await makeDeck(a.id, "One"), await makeDeck(a.id, "Two")];
    await db.deckSave.create({ data: { userId: b.id, deckId: d2.id } });
    const res = await explore.searchExplore({ type: "decks", sort: "recent", page: 1 });
    const marked = await explore.withSaved(res.items, b.id);
    expect(Object.fromEntries(marked.map((i) => [i.id, i.saved]))).toEqual({ [d1.id]: false, [d2.id]: true });
  });
});

describe("search suggestions", () => {
  it("suggests titles, subjects, tags and creators, but only creators with public material, never by email", async () => {
    const a = await makeUser("Marie Curie");
    const quiet = await makeUser("Marie Quiet"); // nothing public
    await makeDeck(quiet.id, "Quiet private", "PRIVATE");
    await makeDeck(a.id, "Radioactivity", "PUBLIC", { subject: "Physics", tags: { create: [{ tag: { create: { name: "radium" } } }] } });

    const s = await explore.suggestions("Marie");
    const creators = s.filter((x) => x.type === "creator");
    expect(creators.map((c) => c.type === "creator" && c.username)).toEqual([a.username]);
    expect(await explore.suggestions(a.email.slice(0, 6))).toEqual([]);
    expect((await explore.suggestions("phys")).some((x) => x.type === "subject" && x.label === "Physics")).toBe(true);
    expect((await explore.suggestions("radi")).map((x) => x.type).sort()).toEqual(["item", "tag"]);
    expect(await explore.suggestions("r")).toEqual([]); // too short to search
  });
});

describe("moderation", () => {
  it("is for administrators only", async () => {
    const a = await makeUser("Ada");
    const d = await makeDeck(a.id, "Deck");
    me = a;
    process.env.ADMIN_USER_IDS = "";
    await expect(moderation.moderateItem("deck", d.id, "remove")).rejects.toThrow("NOT_FOUND");
    await expect(moderation.setFeatured("deck", d.id, true)).rejects.toThrow("NOT_FOUND");
  });

  it("removes an item from everywhere but its owner's library, and the owner can't share it again", async () => {
    const owner = await makeUser("Ada");
    const reporter = await makeUser("Bo");
    const admin = await makeUser("Mod");
    process.env.ADMIN_USER_IDS = admin.id;
    const d = await makeDeck(owner.id, "Spammy", "PUBLIC");
    me = reporter;
    await actions.reportContent({ kind: "deck", id: d.id, reason: "spam", details: "ads" });

    me = admin;
    expect((await moderation.setFeatured("deck", d.id, true)).ok).toBe(true);
    expect((await explore.featured()).map((i) => i.id)).toEqual([d.id]);
    expect((await moderation.moderateItem("deck", d.id, "remove")).ok).toBe(true);

    expect(await explore.featured()).toEqual([]);
    expect((await explore.searchExplore({ type: "all", sort: "recent", page: 1 })).total).toBe(0);
    expect(await db.deck.findFirst({ where: community.readableDeck(d.id, reporter.id) })).toBeNull();
    expect(await db.deck.findFirst({ where: community.readableDeck(d.id, owner.id) })).not.toBeNull();
    expect(await db.report.findFirst({ where: { deckId: d.id } })).toMatchObject({ status: "REVIEWED" });

    me = owner;
    expect(await actions.setVisibility("deck", d.id, "UNLISTED")).toMatchObject({ ok: false });
    // Nor can it be copied and shared that way.
    expect(await actions.duplicateDeck(d.id)).toMatchObject({ ok: false });
    expect((await actions.setVisibility("deck", d.id, "PRIVATE")).ok).toBe(true);

    me = admin;
    await moderation.moderateItem("deck", d.id, "restore");
    me = owner;
    expect((await actions.setVisibility("deck", d.id, "PUBLIC")).ok).toBe(true);
    expect((await explore.searchExplore({ type: "all", sort: "recent", page: 1 })).total).toBe(1);
  });

  it("only features public items", async () => {
    const admin = await makeUser("Mod");
    process.env.ADMIN_USER_IDS = admin.id;
    const d = await makeDeck(admin.id, "Unlisted", "UNLISTED");
    me = admin;
    expect((await moderation.setFeatured("deck", d.id, true)).ok).toBe(false);
  });
});
