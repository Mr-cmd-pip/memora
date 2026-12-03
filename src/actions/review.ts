"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { studyableDeck } from "@/lib/review";
import { NEW_CARD, isCorrect, nextSchedule, type Rating } from "@/lib/srs";
import type { ActionResult } from "@/lib/validation";
import { limit, retryMessage } from "@/lib/rate-limit";

const rateSchema = z.object({
  cardId: z.string().min(1).max(64),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  mode: z.enum(["flashcard", "random", "review", "difficult"]),
});

/**
 * Record one confidence rating and reschedule the card for the person studying.
 * Spaced-repetition state and review history are per user; another user's deck is never changed.
 * Deliberately does not revalidate any path: the study screen keeps its own state.
 */
export async function rateCard(input: {
  cardId: string;
  rating: Rating;
  mode: "flashcard" | "random" | "review" | "difficult";
}): Promise<ActionResult<{ dueAt: string; intervalDays: number }>> {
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
  const next = nextSchedule(prev ?? NEW_CARD, rating, now);
  const correct = isCorrect(rating);

  await db.$transaction([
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
      data: { userId: user.id, cardId, rating, correct, mode, intervalDays: next.intervalDays, reviewedAt: now },
    }),
  ]);

  return { ok: true, data: { dueAt: next.dueAt.toISOString(), intervalDays: next.intervalDays } };
}
