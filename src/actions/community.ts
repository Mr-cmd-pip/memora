"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { SHARED_DECK, SHARED_NOTE, ownNote } from "@/lib/community";
import { ratingColumns } from "@/lib/ratings";
import { tagConnections } from "@/lib/tags";
import { fieldErrors, reportSchema, VISIBILITIES, type ActionResult, type Visibility } from "@/lib/validation";
import { limit, retryMessage } from "@/lib/rate-limit";

type Kind = "note" | "deck";

function isKind(k: unknown): k is Kind {
  return k === "note" || k === "deck";
}

/** Only shared content (public or unlisted) can receive new likes, saves, ratings and reports. */
async function isPublic(kind: Kind, id: string) {
  return kind === "note"
    ? !!(await db.note.findFirst({ where: { id, ...SHARED_NOTE }, select: { id: true } }))
    : !!(await db.deck.findFirst({ where: { id, ...SHARED_DECK }, select: { id: true } }));
}

function revalidateItem(kind: Kind, id: string) {
  revalidatePath(kind === "note" ? `/n/${id}` : `/d/${id}`);
  revalidatePath("/saved");
}

async function counts(kind: Kind, id: string) {
  return kind === "note"
    ? db.note.findUnique({ where: { id }, select: { _count: { select: { likes: true, saves: true } } } })
    : db.deck.findUnique({ where: { id }, select: { _count: { select: { likes: true, saves: true } } } });
}

export async function toggleLike(
  kind: Kind,
  id: string,
): Promise<ActionResult<{ liked: boolean; likes: number }>> {
  const user = await requireUser();
  const rl = limit("engage", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  if (!isKind(kind)) return { ok: false, error: "Invalid item" };

  const existing =
    kind === "note"
      ? await db.noteLike.findUnique({ where: { userId_noteId: { userId: user.id, noteId: id } } })
      : await db.deckLike.findUnique({ where: { userId_deckId: { userId: user.id, deckId: id } } });

  let liked: boolean;
  if (existing) {
    if (kind === "note") await db.noteLike.deleteMany({ where: { userId: user.id, noteId: id } });
    else await db.deckLike.deleteMany({ where: { userId: user.id, deckId: id } });
    liked = false;
  } else {
    if (!(await isPublic(kind, id))) return { ok: false, error: "This item isn't available" };
    try {
      if (kind === "note") await db.noteLike.create({ data: { userId: user.id, noteId: id } });
      else await db.deckLike.create({ data: { userId: user.id, deckId: id } });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
    liked = true;
  }
  const c = await counts(kind, id);
  revalidateItem(kind, id);
  return { ok: true, data: { liked, likes: c?._count.likes ?? 0 } };
}

export async function toggleSave(
  kind: Kind,
  id: string,
): Promise<ActionResult<{ saved: boolean; saves: number }>> {
  const user = await requireUser();
  const rl = limit("engage", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  if (!isKind(kind)) return { ok: false, error: "Invalid item" };

  const existing =
    kind === "note"
      ? await db.noteSave.findUnique({ where: { userId_noteId: { userId: user.id, noteId: id } } })
      : await db.deckSave.findUnique({ where: { userId_deckId: { userId: user.id, deckId: id } } });

  let saved: boolean;
  if (existing) {
    if (kind === "note") await db.noteSave.deleteMany({ where: { userId: user.id, noteId: id } });
    else await db.deckSave.deleteMany({ where: { userId: user.id, deckId: id } });
    saved = false;
  } else {
    if (!(await isPublic(kind, id))) return { ok: false, error: "This item isn't available" };
    try {
      if (kind === "note") await db.noteSave.create({ data: { userId: user.id, noteId: id } });
      else await db.deckSave.create({ data: { userId: user.id, deckId: id } });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
    saved = true;
  }
  const c = await counts(kind, id);
  revalidateItem(kind, id);
  return { ok: true, data: { saved, saves: c?._count.saves ?? 0 } };
}

export async function reportContent(input: {
  kind: Kind;
  id: string;
  reason: string;
  details: string;
}): Promise<ActionResult> {
  const user = await requireUser();
  const rl = limit("report", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    return { ok: false, error: Object.values(errors)[0] ?? "Invalid report", fieldErrors: errors };
  }
  const { kind, id, reason, details } = parsed.data;

  const item =
    kind === "note"
      ? await db.note.findFirst({ where: { id, ...SHARED_NOTE }, select: { userId: true } })
      : await db.deck.findFirst({ where: { id, ...SHARED_DECK }, select: { userId: true } });
  if (!item) return { ok: false, error: "This item isn't available" };
  if (item.userId === user.id) return { ok: false, error: "You can't report your own content" };

  try {
    await db.report.create({
      data: { reporterId: user.id, reason, details, ...(kind === "note" ? { noteId: id } : { deckId: id }) },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "You've already reported this" };
    }
    throw e;
  }
  return { ok: true };
}

/** Owners switch their note or deck between Private, Unlisted (link only) and Public. */
export async function setVisibility(
  kind: Kind,
  id: string,
  visibility: Visibility,
): Promise<ActionResult<{ visibility: Visibility; publishedAt: string | null }>> {
  const user = await requireUser();
  const rl = limit("visibility", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  if (!isKind(kind) || !VISIBILITIES.includes(visibility)) return { ok: false, error: "Invalid request" };
  const sharing = visibility !== "PRIVATE";
  if (sharing && !user.emailVerifiedAt) {
    return { ok: false, error: "Confirm your email address before sharing. Use the link we emailed you, or send a new one from Settings." };
  }
  const removed = "A moderator removed this from the community, so it can't be shared again. You can still use it privately.";

  if (kind === "note") {
    const note = await db.note.findFirst({ where: { id, ...ownNote(user.id) } });
    if (!note) return { ok: false, error: "Note not found" };
    if (sharing) {
      if (note.removedAt) return { ok: false, error: removed };
      if (note.isDraft) return { ok: false, error: "Save the note before sharing it" };
      if (!note.title.trim()) return { ok: false, error: "Give the note a title before sharing it" };
    }
    const updated = await db.note.update({
      where: { id },
      // Who can see it isn't an edit: keep the "Updated" date.
      data: { visibility, updatedAt: note.updatedAt, ...(visibility === "PUBLIC" && !note.publishedAt ? { publishedAt: new Date() } : {}) },
    });
    revalidatePath(`/notes/${id}`);
    revalidatePath(`/n/${id}`);
    revalidatePath("/explore");
    revalidatePath("/profile");
    return { ok: true, data: { visibility, publishedAt: updated.publishedAt?.toISOString() ?? null } };
  }

  const deck = await db.deck.findFirst({ where: { id, userId: user.id }, include: { _count: { select: { cards: true } } } });
  if (!deck) return { ok: false, error: "Deck not found" };
  if (sharing && deck.removedAt) return { ok: false, error: removed };
  if (sharing && deck._count.cards === 0) {
    return { ok: false, error: "Add at least one card before sharing" };
  }
  const updated = await db.deck.update({
    where: { id },
    data: { visibility, updatedAt: deck.updatedAt, ...(visibility === "PUBLIC" && !deck.publishedAt ? { publishedAt: new Date() } : {}) },
  });
  revalidatePath(`/decks/${id}`);
  revalidatePath(`/d/${id}`);
  revalidatePath("/explore");
  revalidatePath("/profile");
  return { ok: true, data: { visibility, publishedAt: updated.publishedAt?.toISOString() ?? null } };
}

/**
 * Rate a shared note or deck from 1 to 5, or clear your rating with 0. Owners can't rate their
 * own work. The item's rating columns are recomputed from the rating rows in the same transaction.
 */
export async function rateContent(
  kind: Kind,
  id: string,
  value: number,
): Promise<ActionResult<{ rating: number; count: number; average: number }>> {
  const user = await requireUser();
  const rl = limit("engage", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  if (!isKind(kind) || !Number.isInteger(value) || value < 0 || value > 5) return { ok: false, error: "Invalid rating" };

  const item =
    kind === "note"
      ? await db.note.findFirst({ where: { id, ...SHARED_NOTE }, select: { userId: true, updatedAt: true } })
      : await db.deck.findFirst({ where: { id, ...SHARED_DECK }, select: { userId: true, updatedAt: true } });
  if (!item) return { ok: false, error: "This item isn't available" };
  if (item.userId === user.id) return { ok: false, error: "You can't rate your own work" };
  // A rating isn't an edit: keep the item's "Updated" date.
  const updatedAt = item.updatedAt;

  const totals = await db.$transaction(async (tx) => {
    if (kind === "note") {
      const key = { userId_noteId: { userId: user.id, noteId: id } };
      if (value === 0) await tx.noteRating.deleteMany({ where: { userId: user.id, noteId: id } });
      else await tx.noteRating.upsert({ where: key, create: { userId: user.id, noteId: id, value }, update: { value } });
      const agg = await tx.noteRating.aggregate({ where: { noteId: id }, _count: { _all: true }, _sum: { value: true } });
      const cols = ratingColumns(agg._count._all, agg._sum.value ?? 0);
      await tx.note.update({ where: { id }, data: { ...cols, updatedAt } });
      return cols;
    }
    const key = { userId_deckId: { userId: user.id, deckId: id } };
    if (value === 0) await tx.deckRating.deleteMany({ where: { userId: user.id, deckId: id } });
    else await tx.deckRating.upsert({ where: key, create: { userId: user.id, deckId: id, value }, update: { value } });
    const agg = await tx.deckRating.aggregate({ where: { deckId: id }, _count: { _all: true }, _sum: { value: true } });
    const cols = ratingColumns(agg._count._all, agg._sum.value ?? 0);
    await tx.deck.update({ where: { id }, data: { ...cols, updatedAt } });
    return cols;
  });
  revalidatePath(kind === "note" ? `/n/${id}` : `/d/${id}`);
  return {
    ok: true,
    data: { rating: value, count: totals.ratingCount, average: totals.ratingCount ? totals.ratingSum / totals.ratingCount : 0 },
  };
}

/** Copy a public deck (and its cards) into the current user's library, keeping attribution. */
export async function duplicateDeck(id: string): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const rl = limit("duplicate", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const source = await db.deck.findFirst({
    where: { id, OR: [SHARED_DECK, { userId: user.id }] },
    include: {
      cards: { orderBy: { position: "asc" } },
      tags: { include: { tag: true } },
      user: { select: { id: true, name: true, username: true } },
    },
  });
  if (!source) return { ok: false, error: "Deck not found" };
  // A removed deck stays out of the community, including as a copy its owner could share.
  if (source.removedAt) return { ok: false, error: "A moderator removed this deck from the community, so it can't be copied." };

  // Copies of copies credit the original creator.
  const ownCopy = source.userId === user.id;
  const attribution = source.sourceAuthorId || source.sourceAuthorName
    ? {
        sourceDeckId: source.sourceDeckId ?? source.id,
        sourceAuthorId: source.sourceAuthorId,
        sourceTitle: source.sourceTitle ?? source.title,
        sourceAuthorName: source.sourceAuthorName,
      }
    : ownCopy
      ? {}
      : {
          sourceDeckId: source.id,
          sourceAuthorId: source.user.id,
          sourceTitle: source.title,
          sourceAuthorName: `${source.user.name} (@${source.user.username})`,
        };

  const copy = await db.deck.create({
    data: {
      userId: user.id,
      title: ownCopy ? `${source.title} (copy)` : source.title,
      description: source.description,
      subject: source.subject,
      category: source.category,
      visibility: "PRIVATE",
      ...attribution,
      tags: { create: await tagConnections(source.tags.map((t) => t.tag.name)) },
      cards: {
        create: source.cards.map((c, i) => ({ question: c.question, answer: c.answer, position: i })),
      },
    },
  });
  revalidatePath("/decks");
  revalidatePath("/dashboard");
  return { ok: true, data: { id: copy.id } };
}
