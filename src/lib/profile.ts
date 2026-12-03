import "server-only";
import { db } from "./db";
import { PUBLIC_DECK, PUBLIC_NOTE } from "./community";

/** Contribution stats for a user's public materials. */
export async function contributionStats(userId: string) {
  const noteWhere = { userId, ...PUBLIC_NOTE };
  const deckWhere = { userId, ...PUBLIC_DECK };
  const [notes, decks, noteLikes, deckLikes, noteSaves, deckSaves, noteViews, deckViews, copies] = await Promise.all([
    db.note.count({ where: noteWhere }),
    db.deck.count({ where: deckWhere }),
    db.noteLike.count({ where: { note: noteWhere } }),
    db.deckLike.count({ where: { deck: deckWhere } }),
    db.noteSave.count({ where: { note: noteWhere } }),
    db.deckSave.count({ where: { deck: deckWhere } }),
    db.noteView.count({ where: { note: noteWhere } }),
    db.deckView.count({ where: { deck: deckWhere } }),
    db.deck.count({ where: { sourceAuthorId: userId } }),
  ]);
  return {
    notes,
    decks,
    likes: noteLikes + deckLikes,
    saves: noteSaves + deckSaves,
    views: noteViews + deckViews,
    copies,
  };
}
