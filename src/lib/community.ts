import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { clientIp } from "./request";

/*
 * Visibility has two meanings, and every query must pick the right one:
 * - listed (PUBLIC_*): shown in Explore, search, profiles, recommendations and counts. Public only.
 * - shared (SHARED_*): open to anyone with the link. Public or unlisted.
 * Content a moderator removed is neither, whatever its visibility; its owner still sees it.
 */
const SHARED_VISIBILITY = { in: ["PUBLIC", "UNLISTED"] };

/** Notes listed for the community: public, saved (not a draft), not in the trash, not removed. */
export const PUBLIC_NOTE: Prisma.NoteWhereInput = { visibility: "PUBLIC", isDraft: false, deletedAt: null, removedAt: null };
/** Notes anyone with the link may open: public or unlisted. */
export const SHARED_NOTE: Prisma.NoteWhereInput = { visibility: SHARED_VISIBILITY, isDraft: false, deletedAt: null, removedAt: null };
/** The owner's notes outside the trash. Use this for every own-note query except the Trash view. */
export const ownNote = (userId: string): Prisma.NoteWhereInput => ({ userId, deletedAt: null });
export const PUBLIC_DECK: Prisma.DeckWhereInput = { visibility: "PUBLIC", removedAt: null };
export const SHARED_DECK: Prisma.DeckWhereInput = { visibility: SHARED_VISIBILITY, removedAt: null };

type Shareable = { visibility: string; removedAt: Date | null; isDraft?: boolean; deletedAt?: Date | null };
/** Whether anyone with the link may open it (public or unlisted). */
export const isShared = (i: Shareable) =>
  (i.visibility === "PUBLIC" || i.visibility === "UNLISTED") && !i.removedAt && !i.isDraft && !i.deletedAt;
/** Whether it appears in Explore, search and profiles. */
export const isListed = (i: Shareable) => isShared(i) && i.visibility === "PUBLIC";

/** A note the viewer may read: shared, or their own. */
export function readableNote(id: string, viewerId?: string): Prisma.NoteWhereInput {
  return { id, OR: viewerId ? [SHARED_NOTE, ownNote(viewerId)] : [SHARED_NOTE] };
}
export function readableDeck(id: string, viewerId?: string): Prisma.DeckWhereInput {
  return { id, OR: viewerId ? [SHARED_DECK, { userId: viewerId }] : [SHARED_DECK] };
}

export const authorSelect = {
  select: { id: true, name: true, username: true, avatarVersion: true },
} as const;
export type Author = { id: string; name: string; username: string; avatarVersion: number };

/**
 * A secret kept in the database, made on first use. It is mixed into anonymous viewer keys so that
 * someone who reads the table can't work an IP address back out by trying addresses.
 */
const SALT_KEY = "analytics.view-salt";
let viewSalt: Promise<string> | undefined;
function getViewSalt() {
  viewSalt ??= (async () => {
    const existing = await db.aiSetting.findUnique({ where: { key: SALT_KEY } });
    if (existing) return existing.value;
    // Two servers may race to create it: the loser's insert fails, and both then read the winner's.
    await db.aiSetting.create({ data: { key: SALT_KEY, value: randomBytes(32).toString("hex"), updatedBy: "system" } }).catch(() => {});
    return (await db.aiSetting.findUniqueOrThrow({ where: { key: SALT_KEY } })).value;
  })().catch((error) => {
    viewSalt = undefined;
    throw error;
  });
  return viewSalt;
}

async function viewerKey(viewerId?: string) {
  if (viewerId) return `u:${viewerId}`;
  const h = await headers();
  // The same trusted address the rate limits use (a client can forge the left-most X-Forwarded-For entry).
  const ip = await clientIp();
  const ua = h.get("user-agent") ?? "";
  // The day is part of the key, so the same visitor can't be followed from one day to the next.
  return "a:" + createHmac("sha256", await getViewSalt()).update(`${ip}|${ua}|${new Date().toISOString().slice(0, 10)}`).digest("hex").slice(0, 32);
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

/** Whether the viewer has liked/saved/reported an item, and their rating (0 = none). */
export async function viewerState(kind: "note" | "deck", id: string, viewerId?: string) {
  if (!viewerId) return { liked: false, saved: false, reported: false, rating: 0 };
  const [like, save, report, rating] =
    kind === "note"
      ? await Promise.all([
          db.noteLike.findUnique({ where: { userId_noteId: { userId: viewerId, noteId: id } } }),
          db.noteSave.findUnique({ where: { userId_noteId: { userId: viewerId, noteId: id } } }),
          db.report.findFirst({ where: { reporterId: viewerId, noteId: id }, select: { id: true } }),
          db.noteRating.findUnique({ where: { userId_noteId: { userId: viewerId, noteId: id } }, select: { value: true } }),
        ])
      : await Promise.all([
          db.deckLike.findUnique({ where: { userId_deckId: { userId: viewerId, deckId: id } } }),
          db.deckSave.findUnique({ where: { userId_deckId: { userId: viewerId, deckId: id } } }),
          db.report.findFirst({ where: { reporterId: viewerId, deckId: id }, select: { id: true } }),
          db.deckRating.findUnique({ where: { userId_deckId: { userId: viewerId, deckId: id } }, select: { value: true } }),
        ]);
  return { liked: !!like, saved: !!save, reported: !!report, rating: rating?.value ?? 0 };
}

