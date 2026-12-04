import "server-only";
import { db } from "./db";
import { PUBLIC_DECK, PUBLIC_NOTE } from "./community";

/** Contribution stats for a user's public materials. */
export async function contributionStats(userId: string) {
  const noteWhere = { userId, ...PUBLIC_NOTE };
  const deckWhere = { userId, ...PUBLIC_DECK };
  const [notes, decks, noteLikes, deckLikes, noteSaves, deckSaves, noteViews, deckViews, copies, noteRatings, deckRatings] = await Promise.all([
    db.note.count({ where: noteWhere }),
    db.deck.count({ where: deckWhere }),
    db.noteLike.count({ where: { note: noteWhere } }),
    db.deckLike.count({ where: { deck: deckWhere } }),
    db.noteSave.count({ where: { note: noteWhere } }),
    db.deckSave.count({ where: { deck: deckWhere } }),
    db.noteView.count({ where: { note: noteWhere } }),
    db.deckView.count({ where: { deck: deckWhere } }),
    db.deck.count({ where: { sourceAuthorId: userId } }),
    db.note.aggregate({ where: noteWhere, _sum: { ratingCount: true, ratingSum: true } }),
    db.deck.aggregate({ where: deckWhere, _sum: { ratingCount: true, ratingSum: true } }),
  ]);
  const ratingCount = (noteRatings._sum.ratingCount ?? 0) + (deckRatings._sum.ratingCount ?? 0);
  const ratingSum = (noteRatings._sum.ratingSum ?? 0) + (deckRatings._sum.ratingSum ?? 0);
  return {
    notes,
    decks,
    likes: noteLikes + deckLikes,
    saves: noteSaves + deckSaves,
    views: noteViews + deckViews,
    copies,
    ratingCount,
    /** Average of every rating their public material has received, or 0. */
    rating: ratingCount ? ratingSum / ratingCount : 0,
  };
}

/** The subjects a creator publishes in, most material first. */
export async function creatorSubjects(userId: string, limit = 8) {
  const [notes, decks] = await Promise.all([
    db.note.groupBy({ by: ["subject"], where: { userId, ...PUBLIC_NOTE, subject: { not: "" } }, _count: { _all: true } }),
    db.deck.groupBy({ by: ["subject"], where: { userId, ...PUBLIC_DECK, subject: { not: "" } }, _count: { _all: true } }),
  ]);
  const counts = new Map<string, number>();
  [...notes, ...decks].forEach((r) => counts.set(r.subject, (counts.get(r.subject) ?? 0) + r._count._all));
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([subject, count]) => ({ subject, count }));
}
