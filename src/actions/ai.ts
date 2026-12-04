"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import {
  AiError,
  DIFFICULTIES,
  MAX_CARDS,
  MODES,
  cleanCards,
  generateCards,
  regenerateCard,
  summarize,
  type GeneratedCard,
  type SummaryResult,
} from "@/lib/ai";
import { loadSource, parseSelection, parseSourceRef, selectionText, sourceSlice } from "@/lib/ai-sources";
import { tagConnections } from "@/lib/tags";
import { CATEGORIES, type ActionResult } from "@/lib/validation";
import { log } from "@/lib/logger";
import { limit, retryMessage } from "@/lib/rate-limit";

const MAX_DECK_CARDS = 500;

/** Only known, length-limited fields reach the database. */
const cardFields = (c: GeneratedCard) => ({
  question: c.question,
  answer: c.answer,
  difficulty: ["easy", "medium", "hard"].includes(c.difficulty ?? "") ? c.difficulty! : "",
  topic: (c.topic ?? "").slice(0, 80),
  source: (c.source ?? "").slice(0, 300),
});

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof AiError) return { ok: false, error: e.message };
  log.error("ai.action_failed", undefined, e);
  return { ok: false, error: "Something went wrong. Please try again." };
}

const sourceInput = z.object({
  source: z.string().max(80),
  pageFrom: z.number().int().min(1).max(10_000).optional(),
  pageTo: z.number().int().min(1).max(10_000).optional(),
  mode: z.enum(MODES).optional(),
  /** Generate from part of a note: character offsets into its content, plus a fingerprint. */
  selection: z.object({ from: z.number().int().min(0), to: z.number().int().min(1), hash: z.string().max(8) }).optional(),
});

async function resolve(userId: string, input: z.infer<typeof sourceInput>) {
  const ref = parseSourceRef(input.source);
  const src = ref ? await loadSource(userId, ref) : null;
  if (!src) throw new AiError("That material wasn't found or you don't have access to it.", "invalid");
  if (input.selection) {
    const sel = parseSelection(input.selection.from, input.selection.to, input.selection.hash);
    const text = sel ? selectionText(src, sel) : null;
    if (!text) throw new AiError("The note has changed since you selected that text. Select it again in the editor.", "invalid");
    return { src, text, label: `${src.title} · selection` };
  }
  const text = sourceSlice(src, input.pageFrom, input.pageTo);
  const pages = input.pageFrom ? (input.pageTo && input.pageTo !== input.pageFrom ? ` · pp. ${input.pageFrom}–${input.pageTo}` : ` · p. ${input.pageFrom}`) : "";
  return { src, text, label: `${src.title}${pages}` };
}

/* ---------- flashcards ---------- */

const generateInput = sourceInput.extend({
  count: z.number().int().min(1).max(MAX_CARDS),
  difficulty: z.enum(DIFFICULTIES),
  avoid: z.array(z.string().max(1000)).max(200).optional(),
});

/** Generate a preview of flashcards. Nothing is saved. */
export async function generateFlashcards(
  input: z.infer<typeof generateInput>,
): Promise<ActionResult<{ cards: GeneratedCard[]; note: string; requested: number; provider: string; cached: boolean; fallback: boolean }>> {
  const user = await requireUser();
  const parsed = generateInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid options" };
  try {
    const { src, text, label } = await resolve(user.id, parsed.data);
    const result = await generateCards({
      mode: parsed.data.mode,
      sourceLabel: label,
      userId: user.id,
      title: src.title,
      text,
      count: parsed.data.count,
      difficulty: parsed.data.difficulty,
      avoid: parsed.data.avoid,
    });
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}

const cardInput = z.object({
  question: z.string().max(1000),
  answer: z.string().max(2000),
  difficulty: z.string().max(10).optional(),
  topic: z.string().max(120).optional(),
  source: z.string().max(400).optional(),
});

/** Replace one card in the preview with a new one. Nothing is saved. */
export async function regenerateFlashcard(
  input: z.infer<typeof sourceInput> & { difficulty: (typeof DIFFICULTIES)[number]; card: GeneratedCard; others: string[] },
): Promise<ActionResult<GeneratedCard>> {
  const user = await requireUser();
  const parsed = sourceInput
    .extend({ difficulty: z.enum(DIFFICULTIES), card: cardInput, others: z.array(z.string().max(1000)).max(100) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid card" };
  try {
    const { src, text, label } = await resolve(user.id, parsed.data);
    const card = await regenerateCard({
      mode: parsed.data.mode,
      sourceLabel: label,
      userId: user.id,
      title: src.title,
      text,
      difficulty: parsed.data.difficulty,
      replace: parsed.data.card,
      others: parsed.data.others,
    });
    return { ok: true, data: card };
  } catch (e) {
    return fail(e);
  }
}

const saveCardsInput = z.object({
  source: z.string().max(80),
  cards: z.array(cardInput).min(1).max(MAX_CARDS * 2),
  target: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("new"),
      title: z.string().trim().min(1, "Give the deck a title").max(120),
      subject: z.string().trim().max(60),
      category: z.string().refine((v) => v === "" || (CATEGORIES as readonly string[]).includes(v)),
    }),
    z.object({ kind: z.literal("existing"), deckId: z.string().min(1).max(64), confirmPublic: z.boolean() }),
  ]),
});

/**
 * Save cards the user reviewed and approved. New decks are always private;
 * adding to a public deck requires explicit confirmation.
 */
export async function saveGeneratedCards(
  input: z.input<typeof saveCardsInput>,
): Promise<ActionResult<{ deckId: string; added: number; skipped: number }>> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = saveCardsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid cards" };
  const { cards: raw, target } = parsed.data;

  // The source must still be readable (it may have been made private since).
  const ref = parseSourceRef(parsed.data.source);
  const src = ref ? await loadSource(user.id, ref) : null;
  if (!src) return { ok: false, error: "The source material is no longer available." };

  const emptyCount = raw.filter((c) => !c.question.trim() || !c.answer.trim()).length;
  if (emptyCount) return { ok: false, error: `${emptyCount} card(s) have an empty question or answer. Fill them in or remove them.` };

  if (target.kind === "new") {
    const cards = cleanCards(raw);
    if (!cards.length) return { ok: false, error: "No valid cards to save." };
    const deck = await db.deck.create({
      data: {
        userId: user.id,
        title: target.title,
        description: `Generated with AI from "${src.title}" and reviewed before saving.`.slice(0, 500),
        subject: target.subject || src.subject,
        category: target.category,
        visibility: "PRIVATE",
        tags: { create: await tagConnections(["ai-generated"]) },
        cards: { create: cards.map((c, i) => ({ ...cardFields(c), position: i, aiGenerated: true })) },
      },
    });
    revalidatePath("/decks");
    revalidatePath("/dashboard");
    return { ok: true, data: { deckId: deck.id, added: cards.length, skipped: raw.length - cards.length } };
  }

  const deck = await db.deck.findFirst({
    where: { id: target.deckId, userId: user.id },
    select: { id: true, visibility: true, cards: { select: { question: true, position: true } } },
  });
  if (!deck) return { ok: false, error: "Deck not found." };
  if (deck.visibility === "PUBLIC" && !target.confirmPublic) {
    return { ok: false, error: "This deck is public. Confirm that the new cards will be visible to everyone." };
  }
  const cards = cleanCards(raw, deck.cards.map((c) => c.question));
  if (!cards.length) return { ok: false, error: "All of these cards already exist in that deck." };
  if (deck.cards.length + cards.length > MAX_DECK_CARDS) {
    return { ok: false, error: `A deck can hold up to ${MAX_DECK_CARDS} cards. Remove some cards or choose another deck.` };
  }
  const start = deck.cards.reduce((m, c) => Math.max(m, c.position + 1), 0);
  await db.$transaction([
    db.card.createMany({
      data: cards.map((c, i) => ({ ...cardFields(c), deckId: deck.id, position: start + i, aiGenerated: true })),
    }),
    db.deck.update({ where: { id: deck.id }, data: { updatedAt: new Date() } }),
  ]);
  revalidatePath("/decks");
  revalidatePath(`/decks/${deck.id}`);
  if (deck.visibility === "PUBLIC") revalidatePath(`/d/${deck.id}`);
  return { ok: true, data: { deckId: deck.id, added: cards.length, skipped: raw.length - cards.length } };
}

/* ---------- summaries ---------- */

/** Generate a summary preview. Nothing is saved. */
export async function summarizeSource(input: z.infer<typeof sourceInput>): Promise<ActionResult<SummaryResult>> {
  const user = await requireUser();
  const parsed = sourceInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid options" };
  try {
    const { src, text } = await resolve(user.id, parsed.data);
    if (src.kind === "summary") return { ok: false, error: "That's already a summary." };
    return { ok: true, data: await summarize({ userId: user.id, title: src.title, text, mode: parsed.data.mode }) };
  } catch (e) {
    return fail(e);
  }
}

const saveSummaryInput = z.object({
  source: z.string().max(80),
  summary: z.string().trim().min(1, "The summary is empty").max(8000),
  keyPoints: z.array(z.string().trim().min(1).max(500)).max(20),
  keyTerms: z.array(z.object({ term: z.string().trim().min(1).max(120), definition: z.string().trim().min(1).max(600) })).max(30),
});

/** Save a reviewed summary as a separate record. The original note is never changed. */
export async function saveSummary(input: z.input<typeof saveSummaryInput>): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = saveSummaryInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid summary" };
  const ref = parseSourceRef(parsed.data.source);
  const src = ref ? await loadSource(user.id, ref) : null;
  if (!src || src.kind === "summary") return { ok: false, error: "The source material is no longer available." };

  const count = await db.noteSummary.count({ where: { userId: user.id } });
  if (count >= 500) return { ok: false, error: "You've reached the limit of 500 saved summaries. Delete some first." };

  const saved = await db.noteSummary.create({
    data: {
      userId: user.id,
      noteId: src.kind === "note" ? src.id : null,
      documentId: src.kind === "document" ? src.id : null,
      sourceTitle: src.title.slice(0, 200),
      summary: parsed.data.summary,
      keyPoints: JSON.stringify(parsed.data.keyPoints),
      keyTerms: JSON.stringify(parsed.data.keyTerms),
    },
  });
  revalidatePath("/ai");
  if (src.kind === "note" && !src.foreign) revalidatePath(`/notes/${src.id}`);
  return { ok: true, data: { id: saved.id } };
}

export async function deleteSummary(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const { count } = await db.noteSummary.deleteMany({ where: { id, userId: user.id } });
  if (!count) return { ok: false, error: "Summary not found" };
  revalidatePath("/ai");
  return { ok: true };
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const { count } = await db.document.deleteMany({ where: { id, userId: user.id } });
  if (!count) return { ok: false, error: "Document not found" };
  revalidatePath("/ai");
  return { ok: true };
}
