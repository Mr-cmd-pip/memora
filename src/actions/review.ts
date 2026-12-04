"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { studyableDeck } from "@/lib/review";
import { FLASHCARD_MODES, NEW_CARD, isCorrect, nextSchedule, type FlashcardMode, type Rating } from "@/lib/srs";
import type { ActionResult } from "@/lib/validation";
import { limit, retryMessage } from "@/lib/rate-limit";

const rateSchema = z.object({
  cardId: z.string().min(1).max(64),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  mode: z.enum(FLASHCARD_MODES),
});

/** Ratings older than this can't be undone (the undo button only offers the last few anyway). */
const UNDO_WINDOW_MS = 60 * 60 * 1000;

/** The schedule fields a rating changes, saved before the rating so it can be undone exactly. */
const snapshotSchema = z
  .object({
    easeFactor: z.number(),
    intervalDays: z.number(),
    repetitions: z.number().int(),
    lapses: z.number().int(),
    reviewCount: z.number().int(),
    correctCount: z.number().int(),
    lastRating: z.number().int().nullable(),
    dueAt: z.string(),
    lastReviewedAt: z.string().nullable(),
  })
  .nullable();

export type RatedCard = {
  logId: string;
  dueAt: string;
  intervalDays: number;
  repetitions: number;
  reviewCount: number;
  lastRating: number;
};

/**
 * Record one confidence rating and reschedule the card for the person studying.
 * Spaced-repetition state and review history are per user; another user's deck is never changed.
 * Deliberately does not revalidate any path: the study screen keeps its own state.
 */
export async function rateCard(input: { cardId: string; rating: Rating; mode: FlashcardMode }): Promise<ActionResult<RatedCard>> {
  const user = await requireUser();
  const rl = limit("study", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = rateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid rating" };
  const { cardId, rating, mode } = parsed.data;

  const card = await db.card.findFirst({
    where: { id: cardId, deck: studyableDeck(user.id) },
    select: { id: true },
  });
  if (!card) return { ok: false, error: "Card not found" };

  const key = { userId_cardId: { userId: user.id, cardId } };
  const prev = await db.cardSchedule.findUnique({ where: key });
  const now = new Date();
  // The stored dates let an early review (studying ahead) count for less than an on-time one.
  const next = nextSchedule(prev ?? NEW_CARD, rating, now, prev ?? undefined);
  const correct = isCorrect(rating);
  const previous = prev
    ? JSON.stringify({
        easeFactor: prev.easeFactor,
        intervalDays: prev.intervalDays,
        repetitions: prev.repetitions,
        lapses: prev.lapses,
        reviewCount: prev.reviewCount,
        correctCount: prev.correctCount,
        lastRating: prev.lastRating,
        dueAt: prev.dueAt.toISOString(),
        lastReviewedAt: prev.lastReviewedAt?.toISOString() ?? null,
      })
    : "null";

  const [schedule, log] = await db.$transaction([
    db.cardSchedule.upsert({
      where: key,
      create: {
        userId: user.id,
        cardId,
        ...next,
        reviewCount: 1,
        correctCount: correct ? 1 : 0,
        lastRating: rating,
        lastReviewedAt: now,
      },
      update: {
        ...next,
        reviewCount: { increment: 1 },
        correctCount: { increment: correct ? 1 : 0 },
        lastRating: rating,
        lastReviewedAt: now,
      },
    }),
    db.reviewLog.create({
      data: { userId: user.id, cardId, rating, correct, mode, intervalDays: next.intervalDays, reviewedAt: now, previous },
    }),
  ]);

  return {
    ok: true,
    data: {
      logId: log.id,
      dueAt: next.dueAt.toISOString(),
      intervalDays: next.intervalDays,
      repetitions: schedule.repetitions,
      reviewCount: schedule.reviewCount,
      lastRating: rating,
    },
  };
}

/**
 * Undo a rating: put the card's schedule back exactly as it was and remove the log entry.
 * Only your own, recent rating, and only while it is still the card's latest one.
 */
export async function undoRating(logId: string): Promise<ActionResult<{ cardId: string }>> {
  const user = await requireUser();
  const rl = limit("study", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  if (typeof logId !== "string" || !logId || logId.length > 64) return { ok: false, error: "Invalid rating" };

  const log = await db.reviewLog.findFirst({ where: { id: logId, userId: user.id } });
  if (!log?.cardId || log.previous === null) return { ok: false, error: "That answer can't be undone" };
  if (Date.now() - log.reviewedAt.getTime() > UNDO_WINDOW_MS) return { ok: false, error: "That answer is too old to undo" };

  const key = { userId_cardId: { userId: user.id, cardId: log.cardId } };
  const current = await db.cardSchedule.findUnique({ where: key, select: { lastReviewedAt: true } });
  // A later rating of the same card has replaced this one; restoring would lose it.
  if (!current || current.lastReviewedAt?.getTime() !== log.reviewedAt.getTime()) {
    return { ok: false, error: "That card has been answered again since" };
  }

  let snapshot: z.infer<typeof snapshotSchema>;
  try {
    snapshot = snapshotSchema.parse(JSON.parse(log.previous));
  } catch {
    return { ok: false, error: "That answer can't be undone" };
  }

  await db.$transaction([
    snapshot
      ? db.cardSchedule.update({
          where: key,
          data: {
            ...snapshot,
            dueAt: new Date(snapshot.dueAt),
            lastReviewedAt: snapshot.lastReviewedAt ? new Date(snapshot.lastReviewedAt) : null,
          },
        })
      : db.cardSchedule.delete({ where: key }),
    db.reviewLog.delete({ where: { id: log.id } }),
  ]);
  return { ok: true, data: { cardId: log.cardId } };
}
