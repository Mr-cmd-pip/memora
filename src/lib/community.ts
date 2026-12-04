import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

/** Notes anyone may see: public, not a draft, and not in the trash. */
export const PUBLIC_NOTE: Prisma.NoteWhereInput = { visibility: "PUBLIC", isDraft: false, deletedAt: null };
/** The owner's notes outside the trash. Use this for every own-note query except the Trash view. */
export const ownNote = (userId: string): Prisma.NoteWhereInput => ({ userId, deletedAt: null });
export const PUBLIC_DECK: Prisma.DeckWhereInput = { visibility: "PUBLIC" };

/** A note the viewer may read: public, or their own. */
export function readableNote(id: string, viewerId?: string): Prisma.NoteWhereInput {
  return { id, OR: viewerId ? [PUBLIC_NOTE, ownNote(viewerId)] : [PUBLIC_NOTE] };
}
export function readableDeck(id: string, viewerId?: string): Prisma.DeckWhereInput {
  return { id, OR: viewerId ? [PUBLIC_DECK, { userId: viewerId }] : [PUBLIC_DECK] };
}

export const authorSelect = {
  select: { id: true, name: true, username: true, avatarVersion: true },
} as const;
export type Author = { id: string; name: string; username: string; avatarVersion: number };

async function viewerKey(viewerId?: string) {
  if (viewerId) return `u:${viewerId}`;
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  const ua = h.get("user-agent") ?? "";
  return "a:" + createHash("sha256").update(`${ip}|${ua}`).digest("hex").slice(0, 32);
}

const today = () => new Date().toISOString().slice(0, 10);

/** Count a view at most once per viewer per item per day. Owners' own views don't count. */
export async function recordView(kind: "note" | "deck", id: string, ownerId: string, viewerId?: string) {
  if (viewerId === ownerId) return;
  const key = await viewerKey(viewerId);
  const day = today();
  try {
    if (kind === "note") {
      await db.noteView.upsert({
        where: { noteId_viewerKey_day: { noteId: id, viewerKey: key, day } },
        update: {},
        create: { noteId: id, viewerKey: key, day },
      });
    } else {
      await db.deckView.upsert({
        where: { deckId_viewerKey_day: { deckId: id, viewerKey: key, day } },
        update: {},
        create: { deckId: id, viewerKey: key, day },
      });
    }
  } catch {
    // A concurrent duplicate view is harmless.
  }
}

/** Whether the viewer has liked/saved/reported an item. */
export async function viewerState(kind: "note" | "deck", id: string, viewerId?: string) {
  if (!viewerId) return { liked: false, saved: false, reported: false };
  const [like, save, report] =
    kind === "note"
      ? await Promise.all([
          db.noteLike.findUnique({ where: { userId_noteId: { userId: viewerId, noteId: id } } }),
          db.noteSave.findUnique({ where: { userId_noteId: { userId: viewerId, noteId: id } } }),
          db.report.findFirst({ where: { reporterId: viewerId, noteId: id }, select: { id: true } }),
        ])
      : await Promise.all([
          db.deckLike.findUnique({ where: { userId_deckId: { userId: viewerId, deckId: id } } }),
          db.deckSave.findUnique({ where: { userId_deckId: { userId: viewerId, deckId: id } } }),
          db.report.findFirst({ where: { reporterId: viewerId, deckId: id }, select: { id: true } }),
        ]);
  return { liked: !!like, saved: !!save, reported: !!report };
}

