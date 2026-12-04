import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { authorSelect, PUBLIC_DECK, PUBLIC_NOTE, type Author } from "./community";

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
  cardCount?: number;
  excerpt?: string;
};

export const SORTS = {
  recent: "Recently published",
  popular: "Most popular",
  liked: "Most liked",
  saved: "Most saved",
} as const;
export type Sort = keyof typeof SORTS;
export type ItemType = "all" | "notes" | "decks";

export const noteFeedInclude = {
  user: authorSelect,
  tags: { include: { tag: true } },
  _count: { select: { likes: true, saves: true, views: true } },
} satisfies Prisma.NoteInclude;

export const deckFeedInclude = {
  user: authorSelect,
  tags: { include: { tag: true } },
  _count: { select: { likes: true, saves: true, views: true, cards: true } },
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
    cardCount: d._count.cards,
  };
}

function noteOrder(sort: Sort): Prisma.NoteOrderByWithRelationInput[] {
  switch (sort) {
    case "popular":
      return [{ views: { _count: "desc" } }, { publishedAt: "desc" }];
    case "liked":
      return [{ likes: { _count: "desc" } }, { publishedAt: "desc" }];
    case "saved":
      return [{ saves: { _count: "desc" } }, { publishedAt: "desc" }];
    default:
      return [{ publishedAt: "desc" }];
  }
}
function deckOrder(sort: Sort): Prisma.DeckOrderByWithRelationInput[] {
  switch (sort) {
    case "popular":
      return [{ views: { _count: "desc" } }, { publishedAt: "desc" }];
    case "liked":
      return [{ likes: { _count: "desc" } }, { publishedAt: "desc" }];
    case "saved":
      return [{ saves: { _count: "desc" } }, { publishedAt: "desc" }];
    default:
      return [{ publishedAt: "desc" }];
  }
}

function metric(sort: Sort, i: FeedItem) {
  return sort === "popular" ? i.views : sort === "liked" ? i.likes : sort === "saved" ? i.saves : 0;
}

export function compareFeed(sort: Sort) {
  return (a: FeedItem, b: FeedItem) =>
    metric(sort, b) - metric(sort, a) || b.publishedAt.getTime() - a.publishedAt.getTime();
}

export type ExploreQuery = {
  q?: string;
  type: ItemType;
  subject?: string;
  category?: string;
  tag?: string;
  sort: Sort;
  page: number;
};

export const PAGE_SIZE = 12;
/** Deepest page "Load more" reaches (600 items); past that, people should narrow the search. */
export const MAX_PAGE = 50;

export async function searchExplore({ q, type, subject, category, tag, sort, page }: ExploreQuery) {
  const limit = page * PAGE_SIZE;
  const query = q?.trim().slice(0, 100);

  const noteWhere: Prisma.NoteWhereInput = {
    ...PUBLIC_NOTE,
    ...(subject ? { subject } : {}),
    ...(category ? { category } : {}),
    ...(tag ? { tags: { some: { tag: { name: tag } } } } : {}),
    ...(query
      ? {
          OR: [
            { title: { contains: query } },
            { description: { contains: query } },
            { subject: { contains: query } },
            { content: { contains: query } },
            { tags: { some: { tag: { name: { contains: query.toLowerCase() } } } } },
          ],
        }
      : {}),
  };
  const deckWhere: Prisma.DeckWhereInput = {
    ...PUBLIC_DECK,
    ...(subject ? { subject } : {}),
    ...(category ? { category } : {}),
    ...(tag ? { tags: { some: { tag: { name: tag } } } } : {}),
    ...(query
      ? {
          OR: [
            { title: { contains: query } },
            { description: { contains: query } },
            { subject: { contains: query } },
            { tags: { some: { tag: { name: { contains: query.toLowerCase() } } } } },
            { cards: { some: { OR: [{ question: { contains: query } }, { answer: { contains: query } }] } } },
          ],
        }
      : {}),
  };

  const [notes, decks, noteTotal, deckTotal] = await Promise.all([
    type === "decks"
      ? []
      : db.note.findMany({ where: noteWhere, include: noteFeedInclude, omit: noteFeedOmit, orderBy: noteOrder(sort), take: limit + 1 }),
    type === "notes"
      ? []
      : db.deck.findMany({ where: deckWhere, include: deckFeedInclude, orderBy: deckOrder(sort), take: limit + 1 }),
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

/** Most engagement (likes, saves, views) in the last 7 days. */
export async function trending(limit = 6) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const recent = { createdAt: { gte: since } };
  const [nl, ns, nv, dl, ds, dv] = await Promise.all([
    db.noteLike.groupBy({ by: ["noteId"], where: { ...recent, note: PUBLIC_NOTE }, _count: { _all: true } }),
    db.noteSave.groupBy({ by: ["noteId"], where: { ...recent, note: PUBLIC_NOTE }, _count: { _all: true } }),
    db.noteView.groupBy({ by: ["noteId"], where: { ...recent, note: PUBLIC_NOTE }, _count: { _all: true } }),
    db.deckLike.groupBy({ by: ["deckId"], where: { ...recent, deck: PUBLIC_DECK }, _count: { _all: true } }),
    db.deckSave.groupBy({ by: ["deckId"], where: { ...recent, deck: PUBLIC_DECK }, _count: { _all: true } }),
    db.deckView.groupBy({ by: ["deckId"], where: { ...recent, deck: PUBLIC_DECK }, _count: { _all: true } }),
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
