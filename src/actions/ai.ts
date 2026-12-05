"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { createHash } from "node:crypto";
import {
  AiError,
  DIFFICULTIES,
  MODES,
  SYSTEM,
  cleanCards,
  generateCards,
  regenerateCard,
  summarize,
  type GeneratedCard,
  type SummaryResult,
} from "@/lib/ai";
import { loadSource, pageSlice, parseSelection, parseSourceRef, selectionText, sourceSlice, type LoadedSource } from "@/lib/ai-sources";
import { allocateCards, splitIntoParts, type Part } from "@/lib/ai/chunking";
import { MAX_CARDS_PER_REQUEST, MAX_CARDS_PER_RUN, MAX_PARTS, PROMPT_OVERHEAD_TOKENS, estimateOutputTokens, estimateTokens } from "@/lib/ai/budget";
import { findInjection } from "@/lib/ai/injection";
import { ANSWER_LENGTHS, LANGUAGE_CODES, MAX_OBJECTIVES_CHARS, MAX_TOPICS, MAX_TOPIC_CHARS, QUESTION_TYPES, cleanOptions } from "@/lib/ai/options";
import { getAiSettings } from "@/lib/ai/config";
import { usageAllowance } from "@/lib/ai";
import { ExtractError, MAX_DOCUMENTS, UPLOADS_PER_HOUR, extractPastedText } from "@/lib/documents";
import { saveExtracted } from "@/lib/document-store";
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
  return { ok: false, error: "We couldn't complete that AI request. Nothing was saved. Please try again in a moment." };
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
    return { src, text, label: `${src.title} · selection`, pages: null, labels: null };
  }
  const text = sourceSlice(src, input.pageFrom, input.pageTo);
  const { pages, labels } = pageSlice(src, input.pageFrom, input.pageTo);
  const pagesLabel = input.pageFrom ? (input.pageTo && input.pageTo !== input.pageFrom ? ` · pp. ${input.pageFrom}–${input.pageTo}` : ` · p. ${input.pageFrom}`) : "";
  return { src, text, label: `${src.title}${src.unit === "page" ? pagesLabel : ""}`, pages, labels };
}

/** The chosen material as parts, each sent in its own request (most material is a single part). */
async function resolveParts(userId: string, input: z.infer<typeof sourceInput>) {
  const r = await resolve(userId, input);
  const { parts, removedChars } = splitIntoParts({ text: r.text, pages: r.pages, labels: r.labels });
  if (!parts.length) throw new AiError("There isn't enough text here to work with. Add more content first.", "invalid");
  if (parts.length > MAX_PARTS) {
    throw new AiError(
      `This selection would need ${parts.length} AI requests; one run can use up to ${MAX_PARTS}. Choose fewer ${r.src.unit}s and generate in several runs.`,
      "too_long",
    );
  }
  return { ...r, parts, removedChars };
}

const partLabel = (src: LoadedSource, label: string, parts: Part[], part: Part) =>
  parts.length > 1 || src.pages ? `${src.title} · ${part.label}` : label;

/* ---------- flashcards ---------- */

const optionsInput = z.object({
  questionType: z.enum(QUESTION_TYPES),
  answerLength: z.enum(ANSWER_LENGTHS),
  language: z.enum(LANGUAGE_CODES),
  topics: z.array(z.string().max(MAX_TOPIC_CHARS * 2)).max(MAX_TOPICS * 2),
  objectives: z.string().max(MAX_OBJECTIVES_CHARS * 2),
});

const runInput = sourceInput.extend({
  count: z.number().int().min(1).max(MAX_CARDS_PER_RUN),
  difficulty: z.enum(DIFFICULTIES),
  options: optionsInput,
});

export type GenerationPlan = {
  parts: { label: string; chars: number; cards: number }[];
  /** Requests that will be sent (parts that get at least one card). */
  requests: number;
  inputTokens: number;
  outputTokens: number;
  /** Characters of repeated headers/footers and duplicate paragraphs left out. */
  removedChars: number;
  /** Lines in the material that look like instructions to an AI. */
  injection: string[];
  remaining: number;
  /** Large runs are shown to the user to confirm before anything is sent. */
  confirm: boolean;
};

/** Work out how a generation run will be sent, and what it will cost, before sending anything. */
export async function planFlashcards(input: z.infer<typeof runInput>): Promise<ActionResult<GenerationPlan>> {
  const user = await requireUser();
  const parsed = runInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid options" };
  try {
    const { parts, removedChars } = await resolveParts(user.id, parsed.data);
    const alloc = allocateCards(parsed.data.count, parts.map((p) => p.text.length));
    const used = parts.filter((_, i) => alloc[i]! > 0);
    const options = cleanOptions(parsed.data.options);
    const inputTokens = used.reduce((n, p) => n + estimateTokens(p.text.length + SYSTEM.length) + PROMPT_OVERHEAD_TOKENS, 0);
    const outputTokens = estimateOutputTokens(parsed.data.count, options.answerLength);
    const [{ remaining }, settings] = await Promise.all([usageAllowance(user.id), getAiSettings()]);
    if (used.length > remaining) {
      return { ok: false, error: `This needs ${used.length} AI requests and you have ${remaining} left this hour. Choose fewer ${parts.length > 1 ? "pages" : "cards"} or try again later.` };
    }
    return {
      ok: true,
      data: {
        parts: parts.map((p, i) => ({ label: p.label, chars: p.text.length, cards: Math.min(MAX_CARDS_PER_REQUEST, alloc[i]!) })),
        requests: used.length,
        inputTokens,
        outputTokens,
        removedChars,
        injection: findInjection(parts.map((p) => p.text).join("\n")),
        remaining,
        confirm: used.length > 1 || inputTokens + outputTokens > settings.limits.comprehensiveConfirmTokens,
      },
    };
  } catch (e) {
    return fail(e);
  }
}

const generateInput = runInput.extend({
  /** Which part of the plan to generate (0-based). */
  part: z.number().int().min(0).max(MAX_PARTS - 1),
  /** "Generate more": questions the model must not repeat (sent in the prompt; bypasses the cache). */
  avoid: z.array(z.string().max(1000)).max(200).optional(),
  /** Questions already in the preview: duplicates are filtered out of the result (not sent). */
  existing: z.array(z.string().max(1000)).max(MAX_CARDS_PER_RUN * 4).optional(),
});

/** Generate a preview of flashcards for one part of the material. Nothing is saved. */
export async function generateFlashcards(
  input: z.infer<typeof generateInput>,
): Promise<ActionResult<{ cards: GeneratedCard[]; note: string; requested: number; provider: string; cached: boolean; fallback: boolean }>> {
  const user = await requireUser();
  const parsed = generateInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid options" };
  try {
    const { src, label, parts } = await resolveParts(user.id, parsed.data);
    const part = parts[parsed.data.part];
    if (!part) return { ok: false, error: "The material has changed. Generate again." };
    // The server decides how many cards each part gets, from the same split the plan used.
    const count = Math.min(MAX_CARDS_PER_REQUEST, allocateCards(parsed.data.count, parts.map((p) => p.text.length))[parsed.data.part]!);
    if (!count) return { ok: true, data: { cards: [], note: "", requested: 0, provider: "none", cached: false, fallback: false } };
    const result = await generateCards({
      mode: parsed.data.mode,
      sourceLabel: partLabel(src, label, parts, part),
      userId: user.id,
      title: src.title,
      text: part.text,
      count,
      difficulty: parsed.data.difficulty,
      options: parsed.data.options,
      avoid: parsed.data.avoid,
      existing: parsed.data.existing,
      chunkHash: part.hash,
    });
    if (!result.cards.length && parts.length === 1) {
      return { ok: false, error: parsed.data.avoid?.length ? "No new cards could be made without repeating the ones you have." : "No usable flashcards could be made from this material." };
    }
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

/** Replace one card in the preview with a new one, from the part it came from. Nothing is saved. */
export async function regenerateFlashcard(
  input: z.infer<typeof sourceInput> & {
    difficulty: (typeof DIFFICULTIES)[number];
    options: z.infer<typeof optionsInput>;
    part: number;
    card: GeneratedCard;
    others: string[];
  },
): Promise<ActionResult<GeneratedCard>> {
  const user = await requireUser();
  const parsed = sourceInput
    .extend({
      difficulty: z.enum(DIFFICULTIES),
      options: optionsInput,
      part: z.number().int().min(0).max(MAX_PARTS - 1),
      card: cardInput,
      others: z.array(z.string().max(1000)).max(100),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid card" };
  try {
    const { src, label, parts } = await resolveParts(user.id, parsed.data);
    const part = parts[parsed.data.part] ?? parts[0]!;
    const card = await regenerateCard({
      mode: parsed.data.mode,
      sourceLabel: partLabel(src, label, parts, part),
      userId: user.id,
      title: src.title,
      text: part.text,
      difficulty: parsed.data.difficulty,
      options: parsed.data.options,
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
  cards: z.array(cardInput).min(1).max(MAX_CARDS_PER_RUN * 4),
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
  if (deck.visibility !== "PRIVATE" && !target.confirmPublic) {
    return { ok: false, error: "This deck is shared. Confirm that the new cards will be visible to anyone who can open it." };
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
  if (deck.visibility !== "PRIVATE") revalidatePath(`/d/${deck.id}`);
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

/* ---------- pasted text ---------- */

const pasteInput = z.object({
  title: z.string().trim().min(1, "Give the text a title").max(120),
  text: z.string().max(500_000, "Pasted text can be up to 500,000 characters. Upload a file for longer material."),
});

/** Save pasted text as a private document, so it can be used like an uploaded file. */
export async function createTextDocument(input: z.input<typeof pasteInput>): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = pasteInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid text" };

  const [recent, total] = await Promise.all([
    db.document.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600_000) } } }),
    db.document.count({ where: { userId: user.id } }),
  ]);
  if (recent >= UPLOADS_PER_HOUR) return { ok: false, error: `You can add up to ${UPLOADS_PER_HOUR} documents per hour. Try again later.` };
  if (total >= MAX_DOCUMENTS) return { ok: false, error: `You can keep up to ${MAX_DOCUMENTS} documents. Delete some first.` };

  try {
    const doc = extractPastedText(parsed.data.text);
    const sha256 = createHash("sha256").update(parsed.data.text).digest("hex");
    const existing = await db.document.findFirst({ where: { userId: user.id, sha256 }, select: { id: true } });
    if (existing) return { ok: true, data: { id: existing.id } };
    const title = parsed.data.title.replace(/[\u0000-\u001f\\/]/g, "").trim() || "Pasted text";
    const saved = await saveExtracted(user.id, { filename: title, sizeBytes: Buffer.byteLength(parsed.data.text), sha256 }, doc);
    revalidatePath("/ai");
    return { ok: true, data: { id: saved.id } };
  } catch (e) {
    if (e instanceof ExtractError) return { ok: false, error: e.message };
    return fail(e);
  }
}
