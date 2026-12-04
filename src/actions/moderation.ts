"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { PUBLIC_DECK, PUBLIC_NOTE } from "@/lib/community";
import type { ActionResult } from "@/lib/validation";

type Kind = "note" | "deck";
const isKind = (k: unknown): k is Kind => k === "note" || k === "deck";

async function requireAdmin() {
  const user = await requireUser();
  // Hide that moderation exists from everyone else.
  if (!isAdmin(user)) notFound();
  return user;
}

function refresh(kind: Kind, id: string) {
  revalidatePath(kind === "note" ? `/n/${id}` : `/d/${id}`);
  revalidatePath("/explore");
  revalidatePath("/admin/reports");
}

/**
 * Act on an item's reports.
 * - remove: take it out of the community. Only its owner can still see it, and they can't share it again.
 * - restore: undo a removal (its visibility is unchanged, so a public item is listed again).
 * - dismiss: close the open reports without changing the item.
 */
export async function moderateItem(kind: Kind, id: string, action: "remove" | "restore" | "dismiss"): Promise<ActionResult> {
  await requireAdmin();
  if (!isKind(kind) || !["remove", "restore", "dismiss"].includes(action)) return { ok: false, error: "Invalid request" };
  const now = new Date();
  const reports = { status: "OPEN", ...(kind === "note" ? { noteId: id } : { deckId: id }) };

  const exists = kind === "note" ? await db.note.findUnique({ where: { id }, select: { updatedAt: true } }) : await db.deck.findUnique({ where: { id }, select: { updatedAt: true } });
  if (!exists) return { ok: false, error: "That item no longer exists" };
  // Moderation isn't an edit by the owner: keep the "Updated" date.
  const updatedAt = exists.updatedAt;

  if (action === "dismiss") {
    await db.report.updateMany({ where: reports, data: { status: "DISMISSED", resolvedAt: now } });
  } else {
    const data = action === "remove" ? { removedAt: now, featuredAt: null, updatedAt } : { removedAt: null, updatedAt };
    await db.$transaction([
      kind === "note" ? db.note.update({ where: { id }, data }) : db.deck.update({ where: { id }, data }),
      ...(action === "remove" ? [db.report.updateMany({ where: reports, data: { status: "REVIEWED", resolvedAt: now } })] : []),
    ]);
  }
  refresh(kind, id);
  return { ok: true };
}

/** Feature a public item in Explore's "Featured" section, or stop featuring it. */
export async function setFeatured(kind: Kind, id: string, featured: boolean): Promise<ActionResult<{ featured: boolean }>> {
  await requireAdmin();
  if (!isKind(kind)) return { ok: false, error: "Invalid request" };
  const item =
    kind === "note"
      ? await db.note.findFirst({ where: { id, ...(featured ? PUBLIC_NOTE : {}) }, select: { updatedAt: true } })
      : await db.deck.findFirst({ where: { id, ...(featured ? PUBLIC_DECK : {}) }, select: { updatedAt: true } });
  if (!item) return { ok: false, error: featured ? "Only public items can be featured" : "That item no longer exists" };
  const data = { featuredAt: featured ? new Date() : null, updatedAt: item.updatedAt };
  if (kind === "note") await db.note.update({ where: { id }, data });
  else await db.deck.update({ where: { id }, data });
  refresh(kind, id);
  return { ok: true, data: { featured } };
}
