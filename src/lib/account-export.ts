import "server-only";
import { db } from "./db";

/**
 * Everything the app holds about one user, as plain data for a download. Every query is scoped to
 * `userId`. It leaves out what would only be a risk to hand out: the password hash, session
 * records, email-link tokens and the raw avatar bytes.
 */
export async function buildAccountExport(userId: string) {
  const own = { userId };
  const [profile, folders, notes, decks, studySessions, schedules, reviewLogs, noteSaves, deckSaves, noteLikes, deckLikes, noteRatings, deckRatings, documents, summaries] =
    await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, username: true, email: true, bio: true, dailyGoal: true, emailVerifiedAt: true, createdAt: true },
      }),
      db.folder.findMany({ where: own }),
      db.note.findMany({ where: own, include: { tags: { include: { tag: { select: { name: true } } } } } }),
      db.deck.findMany({ where: own, include: { cards: { orderBy: { position: "asc" } }, tags: { include: { tag: { select: { name: true } } } } } }),
      db.studySession.findMany({ where: own, include: { results: true } }),
      db.cardSchedule.findMany({ where: own }),
      db.reviewLog.findMany({ where: own }),
      db.noteSave.findMany({ where: own }),
      db.deckSave.findMany({ where: own }),
      db.noteLike.findMany({ where: own }),
      db.deckLike.findMany({ where: own }),
      db.noteRating.findMany({ where: own }),
      db.deckRating.findMany({ where: own }),
      db.document.findMany({ where: own }),
      db.noteSummary.findMany({ where: own }),
    ]);

  const tagNames = (tags: { tag: { name: string } }[]) => tags.map((t) => t.tag.name).sort();
  return {
    exportedAt: new Date().toISOString(),
    format: "cardio-account-export/1",
    profile,
    folders,
    notes: notes.map(({ tags, ...n }) => ({ ...n, tags: tagNames(tags) })),
    decks: decks.map(({ tags, ...d }) => ({ ...d, tags: tagNames(tags) })),
    studyHistory: { sessions: studySessions, cardSchedules: schedules, reviewLog: reviewLogs },
    community: { savedNotes: noteSaves, savedDecks: deckSaves, likedNotes: noteLikes, likedDecks: deckLikes, noteRatings, deckRatings },
    aiStudio: { documents: documents.map(({ pages, chunks, ...d }) => ({ ...d, pages: safeJson(pages), chunks: safeJson(chunks) })), summaries },
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
