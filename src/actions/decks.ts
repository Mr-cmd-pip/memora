"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { studyableDeck } from "@/lib/review";
import { requireUser } from "@/lib/auth";
import { pruneTags, tagConnections } from "@/lib/tags";
import { deckSchema, fieldErrors, studyResultSchema, type ActionResult, type DeckInput } from "@/lib/validation";
import { limit, retryMessage } from "@/lib/rate-limit";
import type { StudyMode } from "@/lib/srs";

function invalid(error: import("zod").ZodError) {
  const errors = fieldErrors(error);
  return { ok: false as const, error: Object.values(errors)[0] ?? "Invalid deck", fieldErrors: errors };
}

/** Create a deck (id = null) or replace a deck's details and full card list. */
export async function saveDeck(
  id: string | null,
  input: DeckInput,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = deckSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { cards, tags, ...fields } = parsed.data;
  const connections = await tagConnections(tags);

  if (!id) {
    const deck = await db.deck.create({
      data: {
        ...fields,
        userId: user.id,
        tags: { create: connections },
        cards: {
          create: cards.map((c, i) => ({ question: c.question, answer: c.answer, position: i })),
        },
      },
    });
    revalidatePath("/decks");
    revalidatePath("/dashboard");
    return { ok: true, data: { id: deck.id } };
  }

  const deck = await db.deck.findFirst({
    where: { id, userId: user.id },
    select: { id: true, cards: { select: { id: true } } },
  });
  if (!deck) return { ok: false, error: "Deck not found" };

  const ownCardIds = new Set(deck.cards.map((c) => c.id));
  // Card ids from the client are trusted only if they already belong to this deck.
  const keptIds = new Set(cards.flatMap((c) => (c.id && ownCardIds.has(c.id) ? [c.id] : [])));

  await db.$transaction([
    db.deckTag.deleteMany({ where: { deckId: id } }),
    db.deck.update({ where: { id }, data: { ...fields, tags: { create: connections } } }),
    db.card.deleteMany({ where: { deckId: id, id: { notIn: [...keptIds] } } }),
    ...cards.map((c, position) =>
      c.id && keptIds.has(c.id)
        ? db.card.update({
            where: { id: c.id },
            data: { question: c.question, answer: c.answer, position },
          })
        : db.card.create({
            data: { deckId: id, question: c.question, answer: c.answer, position },
          }),
    ),
  ]);

  await pruneTags();
  revalidatePath("/decks");
  revalidatePath(`/decks/${id}`);
  revalidatePath(`/d/${id}`);
  revalidatePath("/dashboard");
  return { ok: true, data: { id } };
}

export async function deleteDeck(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const { count } = await db.deck.deleteMany({ where: { id, userId: user.id } });
  if (count === 0) return { ok: false, error: "Deck not found" };
  await pruneTags();
  revalidatePath("/decks");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function recordStudySession(input: {
  deckId: string | null;
  mode?: StudyMode;
  durationSec: number;
  results: { cardId: string; known: boolean }[];
}): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const rl = limit("study", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = studyResultSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { deckId, mode, durationSec, results } = parsed.data;

  // You can study your own decks and any deck shared with you by link.
  const studyable = studyableDeck(user.id);
  let deck: { id: string; userId: string; title: string } | null = null;
  let cardIds: Set<string>;
  if (deckId) {
    const found = await db.deck.findFirst({
      where: { id: deckId, ...studyable },
      select: { id: true, userId: true, title: true, cards: { select: { id: true } } },
    });
    if (!found) return { ok: false, error: "Deck not found" };
    deck = found;
    cardIds = new Set(found.cards.map((c) => c.id));
  } else {
    // A review session across decks: every card must still be in a deck you can study.
    const cards = await db.card.findMany({
      where: { id: { in: results.map((r) => r.cardId) }, deck: studyable },
      select: { id: true },
    });
    cardIds = new Set(cards.map((c) => c.id));
  }

  // Keep one result per card, and only for cards you may study.
  const byCard = new Map<string, boolean>();
  for (const r of results) if (cardIds.has(r.cardId)) byCard.set(r.cardId, r.known);
  if (byCard.size === 0) return { ok: false, error: "No valid card results" };

  const knownCount = [...byCard.values()].filter(Boolean).length;
  const now = new Date();
  // Sessions belong to the person studying. Studying someone else's deck never
  // touches the deck itself or its owner's progress.
  const isOwner = deck?.userId === user.id;
  const [session] = await db.$transaction([
    db.studySession.create({
      data: {
        userId: user.id,
        deckId: deck?.id ?? null,
        deckTitle: deck?.title ?? "Spaced review",
        mode,
        totalCards: byCard.size,
        knownCount,
        practiceCount: byCard.size - knownCount,
        durationSec,
        completedAt: now,
        results: {
          create: [...byCard].map(([cardId, known]) => ({ cardId, known })),
        },
      },
    }),
    ...(deck && isOwner ? [db.deck.update({ where: { id: deck.id }, data: { lastStudiedAt: now } })] : []),
  ]);

  // Review and Difficult sessions draw their cards from data that this session just changed:
  // re-rendering those pages now would replace the summary with "nothing due". Dynamic pages
  // are fetched fresh on the next navigation anyway, so skip revalidation for them.
  if (mode !== "review" && mode !== "difficult") {
    revalidatePath("/dashboard");
    revalidatePath("/analytics");
    revalidatePath("/decks");
    if (deck) revalidatePath(`/decks/${deck.id}`);
  }
  return { ok: true, data: { id: session.id } };
}
