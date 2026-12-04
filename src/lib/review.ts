import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { MASTERY_LEVELS, QUIZ_MODES, difficultyScore, isDifficult, masteryLevel, type Mastery, type MasteryInput, type StudyMode } from "./srs";
import { quizAvailability } from "./quiz";
import { SHARED_DECK } from "./community";

export type QueueCard = { id: string; question: string; answer: string; deckId: string; deckTitle: string };

/** Decks a user may study: their own, or shared ones. Re-checked every time (a deck can go private). */
export const studyableDeck = (userId: string): Prisma.DeckWhereInput => ({
  OR: [{ userId }, SHARED_DECK],
});

const cardSelect = {
  id: true,
  question: true,
  answer: true,
  deckId: true,
  deck: { select: { title: true } },
} as const;

type CardRow = { id: string; question: string; answer: string; deckId: string; deck: { title: string } };
const toQueue = (c: CardRow): QueueCard => ({
  id: c.id,
  question: c.question,
  answer: c.answer,
  deckId: c.deckId,
  deckTitle: c.deck.title,
});

export const NEW_PER_SESSION = 20;
export const MAX_REVIEW_SESSION = 100;

/**
 * Cards due for review, hardest first, followed by a few new cards.
 * Without a deck: due cards from any deck you can study, plus new cards from your own decks.
 * With a deck: only that deck (yours or public), including its new cards.
 */
export async function reviewQueue(userId: string, deckId?: string) {
  const now = new Date();
  const deckFilter: Prisma.DeckWhereInput = deckId ? { id: deckId, ...studyableDeck(userId) } : studyableDeck(userId);

  const due = await db.cardSchedule.findMany({
    where: { userId, dueAt: { lte: now }, card: { deck: deckFilter } },
    include: { card: { select: cardSelect } },
    take: 1000,
  });
  due.sort((a, b) => difficultyScore(b, now) - difficultyScore(a, now));

  const fresh = await db.card.findMany({
    where: {
      deck: deckId ? deckFilter : { userId },
      schedules: { none: { userId } },
    },
    select: cardSelect,
    orderBy: [{ deck: { updatedAt: "desc" } }, { position: "asc" }],
    take: NEW_PER_SESSION,
  });

  const dueCards = due.slice(0, MAX_REVIEW_SESSION).map((s) => toQueue(s.card));
  const newCards = fresh.slice(0, Math.max(0, MAX_REVIEW_SESSION - dueCards.length)).map(toQueue);
  return { due: dueCards, fresh: newCards, dueTotal: due.length };
}

/** Number of scheduled cards due now (for the nav badge and dashboard). */
export function dueCount(userId: string) {
  return db.cardSchedule.count({
    where: { userId, dueAt: { lte: new Date() }, card: { deck: studyableDeck(userId) } },
  });
}

/**
 * Cards in a deck you've struggled with: missed in spaced review, rated low,
 * or marked "Need practice" in earlier study sessions. Hardest first.
 */
export async function difficultCards(userId: string, deckId: string) {
  const deck = await db.deck.findFirst({
    where: { id: deckId, ...studyableDeck(userId) },
    select: { id: true, cards: { select: cardSelect, orderBy: { position: "asc" } } },
  });
  if (!deck) return null;

  const ids = deck.cards.map((c) => c.id);
  const [schedules, misses] = await Promise.all([
    db.cardSchedule.findMany({ where: { userId, cardId: { in: ids } } }),
    db.cardResult.groupBy({
      by: ["cardId"],
      where: { cardId: { in: ids }, known: false, session: { userId } },
      _count: { _all: true },
    }),
  ]);
  const schedById = new Map(schedules.map((s) => [s.cardId, s]));
  const missById = new Map(misses.map((m) => [m.cardId, m._count._all]));
  const now = new Date();

  const scored = deck.cards
    .map((c) => {
      const s = schedById.get(c.id);
      const missed = missById.get(c.id) ?? 0;
      const hard = s ? isDifficult(s) : false;
      if (!hard && missed === 0) return null;
      return { card: toQueue(c), score: (s ? difficultyScore(s, now) : 0) + missed * 1.5 };
    })
    .filter((x): x is { card: QueueCard; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  return scored.map((s) => s.card);
}

/** Each card's review state for the person studying (cards never reviewed are left out). */
export async function scheduleStates(userId: string, cardIds: string[]) {
  if (!cardIds.length) return {} as Record<string, MasteryInput>;
  const rows = await db.cardSchedule.findMany({
    where: { userId, cardId: { in: cardIds } },
    select: { cardId: true, intervalDays: true, repetitions: true, reviewCount: true, lastRating: true },
  });
  return Object.fromEntries(rows.map(({ cardId, ...s }) => [cardId, s])) as Record<string, MasteryInput>;
}

/** How many of a deck's cards are at each mastery level, for the person studying. */
export function masteryBreakdown(cardIds: string[], states: Record<string, MasteryInput>) {
  const counts = Object.fromEntries(MASTERY_LEVELS.map((m) => [m, 0])) as Record<Mastery, number>;
  for (const id of cardIds) counts[masteryLevel(states[id])]++;
  return counts;
}

export type ModeAvailability = { count: number; disabled?: string };

/** Card counts per study mode for one deck (for the mode picker), and why a quiz can't run. */
export async function deckModeCounts(
  userId: string,
  deckId: string,
  cards: { id: string; question: string; answer: string }[],
): Promise<Record<StudyMode, ModeAvailability>> {
  const [due, fresh, difficult] = await Promise.all([
    db.cardSchedule.count({ where: { userId, dueAt: { lte: new Date() }, card: { deckId } } }),
    db.card.count({ where: { deckId, schedules: { none: { userId } } } }),
    difficultCards(userId, deckId),
  ]);
  const n = cards.length;
  const quizzes = Object.fromEntries(
    QUIZ_MODES.map((m) => {
      const a = quizAvailability(m, cards);
      return [m, { count: m === "exam" ? Math.min(n, 20) : n, disabled: a.ok ? undefined : a.reason }];
    }),
  ) as Record<(typeof QUIZ_MODES)[number], ModeAvailability>;
  return {
    flashcard: { count: n },
    random: { count: n },
    review: { count: due + Math.min(fresh, NEW_PER_SESSION) },
    difficult: { count: difficult?.length ?? 0 },
    ...quizzes,
  };
}
