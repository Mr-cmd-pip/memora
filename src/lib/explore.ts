import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { authorSelect, PUBLIC_DECK, PUBLIC_NOTE, SHARED_DECK, SHARED_NOTE, type Author } from "./community";
import { MIN_RATINGS_FOR_RANKING } from "./ratings";

export type FeedItem = {
  kind: "note" | "deck";
  id: string;
  title: string;
  description: string;
  subject: string;
  category: string;
  tags: string[];
  author: Author;
  publishedAt: Date;
  updatedAt: Date;
  likes: number;
  saves: number;
  views: number;
  ratingCount: number;
  /** Average rating, or 0 when unrated. */
  rating: number;
  ratingScore: number;
  featured: boolean;
  cardCount?: number;
  copies?: number;
  excerpt?: string;
  /** Whether the viewer has bookmarked it (set by withSaved). */
  saved?: boolean;
};

/** Mark which items the viewer has bookmarked: two queries for any number of items. */
export async function withSaved<T extends FeedItem>(items: T[], viewerId?: string): Promise<T[]> {
  if (!viewerId || !items.length) return items;
  const noteIds = items.filter((i) => i.kind === "note").map((i) => i.id);
  const deckIds = items.filter((i) => i.kind === "deck").map((i) => i.id);
  const [ns, ds] = await Promise.all([
    noteIds.length ? db.noteSave.findMany({ where: { userId: viewerId, noteId: { in: noteIds } }, select: { noteId: true } }) : [],
    deckIds.length ? db.deckSave.findMany({ where: { userId: viewerId, deckId: { in: deckIds } }, select: { deckId: true } }) : [],
  ]);
  const saved = new Set([...ns.map((x) => `note:${x.noteId}`), ...ds.map((x) => `deck:${x.deckId}`)]);
  return items.map((i) => ({ ...i, saved: saved.has(`${i.kind}:${i.id}`) }));
}

export const SORTS = {
  recent: "Recently published",
  updated: "Recently updated",
  rated: "Top rated",
  popular: "Most viewed",
  liked: "Most liked",
  saved: "Most saved",
} as const;
export type Sort = keyof typeof SORTS;
export type ItemType = "all" | "notes" | "decks";

/** "Published within" filter. */
export const PERIODS = { week: "Past week", month: "Past month", year: "Past year" } as const;
export type Period = keyof typeof PERIODS;
const PERIOD_DAYS: Record<Period, number> = { week: 7, month: 31, year: 366 };

export const noteFeedInclude = {
  user: authorSelect,
  tags: { include: { tag: true } },
  _count: { select: { likes: true, saves: true, views: true } },
} satisfies Prisma.NoteInclude;

export const deckFeedInclude = {
  user: authorSelect,
  tags: { include: { tag: true } },
  _count: { select: { likes: true, saves: true, views: true, cards: true, copies: true } },
} satisfies Prisma.DeckInclude;

/** Feed queries never load full note bodies: the stored excerpt is enough for a card. */
export const noteFeedOmit = { content: true } as const;

type NoteRow = Prisma.NoteGetPayload<{ include: typeof noteFeedInclude; omit: typeof noteFeedOmit }>;
type DeckRow = Prisma.DeckGetPayload<{ include: typeof deckFeedInclude }>;

function plain(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~\-\[\]()!|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function ratingOf(i: { ratingCount: number; ratingAvg: number; ratingScore: number; featuredAt: Date | null }) {
  return {
    ratingCount: i.ratingCount,
    rating: i.ratingAvg,
    ratingScore: i.ratingScore,
    featured: !!i.featuredAt,
  };
}

export function noteToFeed(n: NoteRow): FeedItem {
  return {
    kind: "note",
    id: n.id,
    title: n.title,
    description: n.description,
    subject: n.subject,
    category: n.category,
    tags: n.tags.map((t) => t.tag.name),
    author: n.user,
    publishedAt: n.publishedAt ?? n.updatedAt,
    updatedAt: n.updatedAt,
    likes: n._count.likes,
    saves: n._count.saves,
    views: n._count.views,
    ...ratingOf(n),
    excerpt: n.description ? undefined : plain(n.excerpt),
  };
}

export function deckToFeed(d: DeckRow): FeedItem {
  return {
    kind: "deck",
    id: d.id,
    title: d.title,
    description: d.description,
    subject: d.subject,
    category: d.category,
    tags: d.tags.map((t) => t.tag.name),
    author: d.user,
    publishedAt: d.publishedAt ?? d.updatedAt,
    updatedAt: d.updatedAt,
    likes: d._count.likes,
    saves: d._count.saves,
    views: d._count.views,
    ...ratingOf(d),
    cardCount: d._count.cards,
    copies: d._count.copies,
  };
}

/** Database order for a sort. Notes and decks are fetched separately, then merged with compareFeed. */
function order(sort: Sort) {
  switch (sort) {
    case "updated":
      return [{ updatedAt: "desc" as const }];
    case "rated":
      return [{ ratingScore: "desc" as const }, { publishedAt: "desc" as const }];
    case "popular":
      return [{ views: { _count: "desc" as const } }, { publishedAt: "desc" as const }];
    case "liked":
      return [{ likes: { _count: "desc" as const } }, { publishedAt: "desc" as const }];
    case "saved":
      return [{ saves: { _count: "desc" as const } }, { publishedAt: "desc" as const }];
    default:
      return [{ publishedAt: "desc" as const }];
  }
}

/** The value each sort ranks by, so merged note and deck lists keep the database's order. */
function metric(sort: Sort, i: FeedItem) {
  switch (sort) {
    case "updated":
      return i.updatedAt.getTime();
    case "rated":
      return i.ratingScore;
    case "popular":
      return i.views;
    case "liked":
      return i.likes;
    case "saved":
      return i.saves;
    default:
      return i.publishedAt.getTime();
  }
}

export function compareFeed(sort: Sort) {
  return (a: FeedItem, b: FeedItem) => metric(sort, b) - metric(sort, a) || b.publishedAt.getTime() - a.publishedAt.getTime();
}

export type ExploreFilters = {
  q?: string;
  type: ItemType;
  subject?: string;
  category?: string;
  tag?: string;
  /** Creator's username. */
  author?: string;
  period?: Period;
  /** Minimum average rating (3 or 4). */
  minRating?: number;
  sort: Sort;
};
export type ExploreQuery = ExploreFilters & { page: number };

/** Filters shared by notes and decks (everything except the text search). */
function commonWhere({ subject, category, tag, author, period, minRating }: ExploreFilters) {
  const since = period ? new Date(Date.now() - PERIOD_DAYS[period] * 86_400_000) : undefined;
  return {
    ...(subject ? { subject } : {}),
    ...(category ? { category } : {}),
    ...(tag ? { tags: { some: { tag: { name: tag } } } } : {}),
    ...(author ? { user: { username: author.toLowerCase() } } : {}),
    ...(since ? { publishedAt: { gte: since } } : {}),
    ...(minRating ? { ratingAvg: { gte: minRating } } : {}),
  };
}

export const PAGE_SIZE = 12;
/** Deepest page "Load more" reaches (600 items); past that, people should narrow the search. */
export const MAX_PAGE = 50;

export async function searchExplore(f: ExploreQuery) {
  const { q, type, sort, page } = f;
  const limit = page * PAGE_SIZE;
  const query = q?.trim().slice(0, 100);
  const common = commonWhere(f);

  const noteWhere: Prisma.NoteWhereInput = {
    ...PUBLIC_NOTE,
    ...common,
    ...(query
      ? {
          OR: [
            { title: { contains: query } },
            { description: { contains: query } },
            { subject: { contains: query } },
            { content: { contains: query } },
            { tags: { some: { tag: { name: { contains: query.toLowerCase() } } } } },
            { user: { username: { contains: query.toLowerCase() } } },
            { user: { name: { contains: query } } },
          ],
        }
      : {}),
  };
  const deckWhere: Prisma.DeckWhereInput = {
    ...PUBLIC_DECK,
    ...common,
    ...(query
      ? {
          OR: [
            { title: { contains: query } },
            { description: { contains: query } },
            { subject: { contains: query } },
            { tags: { some: { tag: { name: { contains: query.toLowerCase() } } } } },
            { user: { username: { contains: query.toLowerCase() } } },
            { user: { name: { contains: query } } },
            { cards: { some: { OR: [{ question: { contains: query } }, { answer: { contains: query } }] } } },
          ],
        }
      : {}),
  };

  const [notes, decks, noteTotal, deckTotal] = await Promise.all([
    type === "decks"
      ? []
      : db.note.findMany({ where: noteWhere, include: noteFeedInclude, omit: noteFeedOmit, orderBy: order(sort), take: limit + 1 }),
    type === "notes"
      ? []
      : db.deck.findMany({ where: deckWhere, include: deckFeedInclude, orderBy: order(sort), take: limit + 1 }),
    type === "decks" ? 0 : db.note.count({ where: noteWhere }),
    type === "notes" ? 0 : db.deck.count({ where: deckWhere }),
  ]);

  const merged = [...notes.map(noteToFeed), ...decks.map(deckToFeed)].sort(compareFeed(sort));
  return { items: merged.slice(0, limit), hasMore: merged.length > limit && page < MAX_PAGE, total: noteTotal + deckTotal };
}

/** Filter options drawn from public content. */
export async function exploreFacets() {
  const [noteSubjects, deckSubjects, noteTags, deckTags] = await Promise.all([
    db.note.findMany({ where: { ...PUBLIC_NOTE, subject: { not: "" } }, distinct: ["subject"], select: { subject: true } }),
    db.deck.findMany({ where: { ...PUBLIC_DECK, subject: { not: "" } }, distinct: ["subject"], select: { subject: true } }),
    db.noteTag.groupBy({ by: ["tagId"], where: { note: PUBLIC_NOTE }, _count: { _all: true } }),
    db.deckTag.groupBy({ by: ["tagId"], where: { deck: PUBLIC_DECK }, _count: { _all: true } }),
  ]);
  const subjects = [...new Set([...noteSubjects, ...deckSubjects].map((s) => s.subject))].sort((a, b) =>
    a.localeCompare(b),
  );
  const tagCounts = new Map<string, number>();
  for (const r of [...noteTags, ...deckTags]) tagCounts.set(r.tagId, (tagCounts.get(r.tagId) ?? 0) + r._count._all);
  const topIds = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16).map(([id]) => id);
  const tags = await db.tag.findMany({ where: { id: { in: topIds } }, select: { id: true, name: true } });
  const tagNames = topIds.map((id) => tags.find((t) => t.id === id)?.name).filter((n): n is string => !!n);
  return { subjects, tags: tagNames };
}

/**
 * Most activity in the last 7 days: likes, saves, views, ratings, and (for decks) people other
 * than the owner studying them. Only real activity counts, so this is empty until there is some.
 */
export async function trending(limit = 6) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const recent = { createdAt: { gte: since } };
  const [nl, ns, nv, dl, ds, dv, nr, dr, studies] = await Promise.all([
    db.noteLike.groupBy({ by: ["noteId"], where: { ...recent, note: PUBLIC_NOTE }, _count: { _all: true } }),
    db.noteSave.groupBy({ by: ["noteId"], where: { ...recent, note: PUBLIC_NOTE }, _count: { _all: true } }),
    db.noteView.groupBy({ by: ["noteId"], where: { ...recent, note: PUBLIC_NOTE }, _count: { _all: true } }),
    db.deckLike.groupBy({ by: ["deckId"], where: { ...recent, deck: PUBLIC_DECK }, _count: { _all: true } }),
    db.deckSave.groupBy({ by: ["deckId"], where: { ...recent, deck: PUBLIC_DECK }, _count: { _all: true } }),
    db.deckView.groupBy({ by: ["deckId"], where: { ...recent, deck: PUBLIC_DECK }, _count: { _all: true } }),
    db.noteRating.groupBy({ by: ["noteId"], where: { updatedAt: { gte: since }, note: PUBLIC_NOTE }, _count: { _all: true } }),
    db.deckRating.groupBy({ by: ["deckId"], where: { updatedAt: { gte: since }, deck: PUBLIC_DECK }, _count: { _all: true } }),
    // Who studied which public deck this week (capped; enough to rank a handful).
    db.studySession.findMany({
      where: { completedAt: { gte: since }, deck: PUBLIC_DECK },
      select: { userId: true, deckId: true, deck: { select: { userId: true } } },
      take: 5000,
    }),
  ]);
  // Saves and likes signal more intent than a view.
  const score = new Map<string, number>();
  const add = (key: string, n: number, w: number) => score.set(key, (score.get(key) ?? 0) + n * w);
  nl.forEach((r) => add(`note:${r.noteId}`, r._count._all, 3));
  ns.forEach((r) => add(`note:${r.noteId}`, r._count._all, 4));
  nv.forEach((r) => add(`note:${r.noteId}`, r._count._all, 1));
  dl.forEach((r) => add(`deck:${r.deckId}`, r._count._all, 3));
  ds.forEach((r) => add(`deck:${r.deckId}`, r._count._all, 4));
  dv.forEach((r) => add(`deck:${r.deckId}`, r._count._all, 1));
  nr.forEach((r) => add(`note:${r.noteId}`, r._count._all, 3));
  dr.forEach((r) => add(`deck:${r.deckId}`, r._count._all, 3));
  // Each person studying a deck counts once, however many sessions; the owner doesn't count.
  const learners = new Set(studies.filter((x) => x.deckId && x.userId !== x.deck?.userId).map((x) => `${x.deckId}|${x.userId}`));
  learners.forEach((k) => add(`deck:${k.split("|")[0]}`, 1, 4));

  const top = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  const noteIds = top.filter(([k]) => k.startsWith("note:")).map(([k]) => k.slice(5));
  const deckIds = top.filter(([k]) => k.startsWith("deck:")).map(([k]) => k.slice(5));
  const [notes, decks] = await Promise.all([
    db.note.findMany({ where: { id: { in: noteIds }, ...PUBLIC_NOTE }, include: noteFeedInclude, omit: noteFeedOmit }),
    db.deck.findMany({ where: { id: { in: deckIds }, ...PUBLIC_DECK }, include: deckFeedInclude }),
  ]);
  const byKey = new Map<string, FeedItem>([
    ...notes.map((n) => [`note:${n.id}`, noteToFeed(n)] as const),
    ...decks.map((d) => [`deck:${d.id}`, deckToFeed(d)] as const),
  ]);
  return top.map(([k]) => byKey.get(k)).filter((i): i is FeedItem => !!i);
}

/**
 * Public material from other people that matches the subjects, categories and tags
 * the user works with (their own content plus what they liked or saved).
 */
export async function recommended(userId: string, limit = 6) {
  const [ownNotes, ownDecks, likedNotes, savedNotes, likedDecks, savedDecks] = await Promise.all([
    db.note.findMany({ where: { userId, deletedAt: null }, select: { subject: true, category: true, tags: { select: { tagId: true } } }, take: 200 }),
    db.deck.findMany({ where: { userId }, select: { subject: true, category: true, tags: { select: { tagId: true } } }, take: 200 }),
    db.noteLike.findMany({ where: { userId }, select: { note: { select: { id: true, subject: true, category: true } } }, take: 200 }),
    db.noteSave.findMany({ where: { userId }, select: { noteId: true }, take: 500 }),
    db.deckLike.findMany({ where: { userId }, select: { deck: { select: { id: true, subject: true, category: true } } }, take: 200 }),
    db.deckSave.findMany({ where: { userId }, select: { deckId: true }, take: 500 }),
  ]);

  const subjects = new Set<string>();
  const categories = new Set<string>();
  const tagIds = new Set<string>();
  for (const x of [...ownNotes, ...ownDecks]) {
    if (x.subject) subjects.add(x.subject);
    if (x.category) categories.add(x.category);
    x.tags.forEach((t) => tagIds.add(t.tagId));
  }
  for (const x of [...likedNotes.map((l) => l.note), ...likedDecks.map((l) => l.deck)]) {
    if (x.subject) subjects.add(x.subject);
    if (x.category) categories.add(x.category);
  }
  const seenNotes = [...savedNotes.map((s) => s.noteId), ...likedNotes.map((l) => l.note.id)];
  const seenDecks = [...savedDecks.map((s) => s.deckId), ...likedDecks.map((l) => l.deck.id)];

  const interests = [
    ...(subjects.size ? [{ subject: { in: [...subjects] } }] : []),
    ...(categories.size ? [{ category: { in: [...categories] } }] : []),
    ...(tagIds.size ? [{ tags: { some: { tagId: { in: [...tagIds] } } } }] : []),
  ];

  const [notes, decks] = await Promise.all([
    db.note.findMany({
      where: { ...PUBLIC_NOTE, userId: { not: userId }, id: { notIn: seenNotes }, ...(interests.length ? { OR: interests } : {}) },
      include: noteFeedInclude, omit: noteFeedOmit,
      orderBy: [{ likes: { _count: "desc" } }, { publishedAt: "desc" }],
      take: limit,
    }),
    db.deck.findMany({
      where: { ...PUBLIC_DECK, userId: { not: userId }, id: { notIn: seenDecks }, ...(interests.length ? { OR: interests } : {}) },
      include: deckFeedInclude,
      orderBy: [{ likes: { _count: "desc" } }, { publishedAt: "desc" }],
      take: limit,
    }),
  ]);
  return {
    personalized: interests.length > 0,
    items: [...notes.map(noteToFeed), ...decks.map(deckToFeed)].sort(compareFeed("liked")).slice(0, limit),
  };
}

/** Items a moderator chose for the Featured section, newest pick first. Empty unless someone chose. */
export async function featured(limit = 6) {
  const [notes, decks] = await Promise.all([
    db.note.findMany({ where: { ...PUBLIC_NOTE, featuredAt: { not: null } }, include: noteFeedInclude, omit: noteFeedOmit, orderBy: { featuredAt: "desc" }, take: limit }),
    db.deck.findMany({ where: { ...PUBLIC_DECK, featuredAt: { not: null } }, include: deckFeedInclude, orderBy: { featuredAt: "desc" }, take: limit }),
  ]);
  const at = new Map<string, number>([
    ...notes.map((n) => [`note:${n.id}`, n.featuredAt!.getTime()] as const),
    ...decks.map((d) => [`deck:${d.id}`, d.featuredAt!.getTime()] as const),
  ]);
  return [...notes.map(noteToFeed), ...decks.map(deckToFeed)]
    .sort((a, b) => at.get(`${b.kind}:${b.id}`)! - at.get(`${a.kind}:${a.id}`)!)
    .slice(0, limit);
}

/** Highest-rated items with enough ratings to mean something. */
export async function topRated(limit = 6) {
  const enough = { ratingCount: { gte: MIN_RATINGS_FOR_RANKING } };
  const [notes, decks] = await Promise.all([
    db.note.findMany({ where: { ...PUBLIC_NOTE, ...enough }, include: noteFeedInclude, omit: noteFeedOmit, orderBy: [{ ratingScore: "desc" }, { publishedAt: "desc" }], take: limit }),
    db.deck.findMany({ where: { ...PUBLIC_DECK, ...enough }, include: deckFeedInclude, orderBy: [{ ratingScore: "desc" }, { publishedAt: "desc" }], take: limit }),
  ]);
  return [...notes.map(noteToFeed), ...decks.map(deckToFeed)].sort(compareFeed("rated")).slice(0, limit);
}

export type SubjectCount = { subject: string; notes: number; decks: number; total: number };

/** Subjects with the most public material, with real counts. */
export async function popularSubjects(limit = 12): Promise<SubjectCount[]> {
  const [notes, decks] = await Promise.all([
    db.note.groupBy({ by: ["subject"], where: { ...PUBLIC_NOTE, subject: { not: "" } }, _count: { _all: true } }),
    db.deck.groupBy({ by: ["subject"], where: { ...PUBLIC_DECK, subject: { not: "" } }, _count: { _all: true } }),
  ]);
  const map = new Map<string, SubjectCount>();
  const get = (subject: string) => map.get(subject) ?? map.set(subject, { subject, notes: 0, decks: 0, total: 0 }).get(subject)!;
  notes.forEach((n) => (get(n.subject).notes = n._count._all));
  decks.forEach((d) => (get(d.subject).decks = d._count._all));
  return [...map.values()]
    .map((c) => ({ ...c, total: c.notes + c.decks }))
    .sort((a, b) => b.total - a.total || a.subject.localeCompare(b.subject))
    .slice(0, limit);
}

/** How much the community has published, for the empty state and headings. */
export async function communityTotals() {
  const [notes, decks] = await Promise.all([db.note.count({ where: PUBLIC_NOTE }), db.deck.count({ where: PUBLIC_DECK })]);
  return { notes, decks, total: notes + decks };
}

export type Suggestion =
  | { type: "item"; kind: "note" | "deck"; id: string; label: string; detail: string }
  | { type: "subject"; label: string; detail: string }
  | { type: "tag"; label: string; detail: string }
  | { type: "creator"; label: string; detail: string; username: string };

/**
 * Search-as-you-type suggestions from listed material only: titles, subjects, tags, and creators
 * who have published something. Never searches note bodies (too slow) or email addresses.
 */
export async function suggestions(raw: string, limit = 4): Promise<Suggestion[]> {
  const q = raw.trim().replace(/\s+/g, " ").slice(0, 60);
  if (q.length < 2) return [];
  const lower = q.toLowerCase();
  const [notes, decks, noteSubjects, deckSubjects, tags, creators] = await Promise.all([
    db.note.findMany({ where: { ...PUBLIC_NOTE, title: { contains: q } }, select: { id: true, title: true, subject: true }, orderBy: { likes: { _count: "desc" } }, take: limit }),
    db.deck.findMany({ where: { ...PUBLIC_DECK, title: { contains: q } }, select: { id: true, title: true, subject: true, _count: { select: { cards: true } } }, orderBy: { likes: { _count: "desc" } }, take: limit }),
    db.note.groupBy({ by: ["subject"], where: { ...PUBLIC_NOTE, subject: { contains: q } }, _count: { _all: true } }),
    db.deck.groupBy({ by: ["subject"], where: { ...PUBLIC_DECK, subject: { contains: q } }, _count: { _all: true } }),
    db.tag.findMany({
      where: { name: { contains: lower }, OR: [{ notes: { some: { note: PUBLIC_NOTE } } }, { decks: { some: { deck: PUBLIC_DECK } } }] },
      select: { name: true, _count: { select: { notes: { where: { note: PUBLIC_NOTE } }, decks: { where: { deck: PUBLIC_DECK } } } } },
      take: 20,
    }),
    db.user.findMany({
      where: {
        OR: [{ username: { contains: lower } }, { name: { contains: q } }],
        AND: [{ OR: [{ notes: { some: PUBLIC_NOTE } }, { decks: { some: PUBLIC_DECK } }] }],
      },
      select: { username: true, name: true },
      take: limit,
    }),
  ]);

  const subjectCounts = new Map<string, number>();
  [...noteSubjects, ...deckSubjects].forEach((x) => subjectCounts.set(x.subject, (subjectCounts.get(x.subject) ?? 0) + x._count._all));
  const subjects = [...subjectCounts.entries()]
    .sort((a, b) => Number(b[0].toLowerCase().startsWith(lower)) - Number(a[0].toLowerCase().startsWith(lower)) || b[1] - a[1])
    .slice(0, 3);
  const tagList = tags
    .map((t) => ({ name: t.name, count: t._count.notes + t._count.decks }))
    .filter((t) => t.count > 0)
    .sort((a, b) => Number(b.name.startsWith(lower)) - Number(a.name.startsWith(lower)) || b.count - a.count)
    .slice(0, 3);
  const items = [
    ...notes.map((n) => ({ type: "item" as const, kind: "note" as const, id: n.id, label: n.title || "Untitled", detail: n.subject ? `Note · ${n.subject}` : "Note" })),
    ...decks.map((d) => ({ type: "item" as const, kind: "deck" as const, id: d.id, label: d.title, detail: `Deck · ${d._count.cards} card${d._count.cards === 1 ? "" : "s"}` })),
  ];
  return [
    ...items
      .sort((a, b) => Number(b.label.toLowerCase().startsWith(lower)) - Number(a.label.toLowerCase().startsWith(lower)))
      .slice(0, 5),
    ...subjects.map(([label, n]) => ({ type: "subject" as const, label, detail: `Subject · ${n} item${n === 1 ? "" : "s"}` })),
    ...tagList.map((t) => ({ type: "tag" as const, label: t.name, detail: `Tag · ${t.count} item${t.count === 1 ? "" : "s"}` })),
    ...creators.map((c) => ({ type: "creator" as const, label: c.name, username: c.username, detail: `Creator · @${c.username}` })),
  ];
}

export type Preview =
  | { kind: "deck"; id: string; title: string; description: string; cardCount: number; cards: { question: string; answer: string }[] }
  | { kind: "note"; id: string; title: string; description: string; excerpt: string };

/** A quick look at a shared item: its first cards, or the start of the note. */
export async function preview(kind: "note" | "deck", id: string): Promise<Preview | null> {
  if (kind === "deck") {
    const d = await db.deck.findFirst({
      where: { id, ...SHARED_DECK },
      select: { id: true, title: true, description: true, _count: { select: { cards: true } }, cards: { orderBy: { position: "asc" }, take: 5, select: { question: true, answer: true } } },
    });
    return d && { kind: "deck", id: d.id, title: d.title, description: d.description, cardCount: d._count.cards, cards: d.cards };
  }
  const n = await db.note.findFirst({ where: { id, ...SHARED_NOTE }, select: { id: true, title: true, description: true, excerpt: true } });
  return n && { kind: "note", id: n.id, title: n.title || "Untitled", description: n.description, excerpt: n.excerpt };
}
