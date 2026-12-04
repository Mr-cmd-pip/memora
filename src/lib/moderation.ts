import "server-only";
import { db } from "./db";
import { authorSelect, type Author } from "./community";

export type ModerationItem = {
  kind: "note" | "deck";
  id: string;
  title: string;
  owner: Author;
  visibility: string;
  removedAt: Date | null;
  featuredAt: Date | null;
  openReports: number;
  reports: { id: string; reason: string; details: string; createdAt: Date; reporter: string }[];
};

const reportSelect = {
  where: { status: "OPEN" },
  orderBy: { createdAt: "desc" },
  take: 20,
  select: { id: true, reason: true, details: true, createdAt: true, reporter: { select: { username: true } } },
} as const;

const itemSelect = {
  id: true,
  title: true,
  visibility: true,
  removedAt: true,
  featuredAt: true,
  user: authorSelect,
  reports: reportSelect,
  _count: { select: { reports: { where: { status: "OPEN" } } } },
} as const;

type Row = {
  id: string;
  title: string;
  visibility: string;
  removedAt: Date | null;
  featuredAt: Date | null;
  user: Author;
  reports: { id: string; reason: string; details: string; createdAt: Date; reporter: { username: string } }[];
  _count: { reports: number };
};

const toItem = (kind: "note" | "deck", r: Row): ModerationItem => ({
  kind,
  id: r.id,
  title: r.title || "Untitled",
  owner: r.user,
  visibility: r.visibility,
  removedAt: r.removedAt,
  featuredAt: r.featuredAt,
  openReports: r._count.reports,
  reports: r.reports.map((x) => ({ id: x.id, reason: x.reason, details: x.details, createdAt: x.createdAt, reporter: x.reporter.username })),
});

/** Items with open reports (most reported first), removed items, and featured items. */
export async function moderationQueue() {
  const open = { reports: { some: { status: "OPEN" } } };
  const [notes, decks, removedNotes, removedDecks, featuredNotes, featuredDecks] = await Promise.all([
    db.note.findMany({ where: open, select: itemSelect, take: 100 }),
    db.deck.findMany({ where: open, select: itemSelect, take: 100 }),
    db.note.findMany({ where: { removedAt: { not: null } }, select: itemSelect, orderBy: { removedAt: "desc" }, take: 50 }),
    db.deck.findMany({ where: { removedAt: { not: null } }, select: itemSelect, orderBy: { removedAt: "desc" }, take: 50 }),
    db.note.findMany({ where: { featuredAt: { not: null } }, select: itemSelect, orderBy: { featuredAt: "desc" }, take: 50 }),
    db.deck.findMany({ where: { featuredAt: { not: null } }, select: itemSelect, orderBy: { featuredAt: "desc" }, take: 50 }),
  ]);
  const reported = [...notes.map((n) => toItem("note", n)), ...decks.map((d) => toItem("deck", d))].sort(
    (a, b) => b.openReports - a.openReports || (b.reports[0]?.createdAt.getTime() ?? 0) - (a.reports[0]?.createdAt.getTime() ?? 0),
  );
  const removed = [...removedNotes.map((n) => toItem("note", n)), ...removedDecks.map((d) => toItem("deck", d))].sort(
    (a, b) => b.removedAt!.getTime() - a.removedAt!.getTime(),
  );
  const featured = [...featuredNotes.map((n) => toItem("note", n)), ...featuredDecks.map((d) => toItem("deck", d))].sort(
    (a, b) => b.featuredAt!.getTime() - a.featuredAt!.getTime(),
  );
  return { reported, removed, featured };
}
