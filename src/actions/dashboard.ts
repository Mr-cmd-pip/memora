"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { PUBLIC_DECK, PUBLIC_NOTE, ownNote } from "@/lib/community";
import { GOAL_MAX, GOAL_MIN, RECENT_KEEP } from "@/lib/dashboard-limits";
import { limit, retryMessage } from "@/lib/rate-limit";
import type { ActionResult } from "@/lib/validation";

const openSchema = z.object({ kind: z.enum(["note", "deck"]), id: z.string().min(1).max(64) });

/**
 * Remember that the signed-in user opened a note or deck, for "Recently opened".
 * Called from the page after it renders (never during render), and only for items they can read.
 * Best effort: failures are ignored.
 */
export async function recordOpen(input: { kind: "note" | "deck"; id: string }): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const parsed = openSchema.safeParse(input);
  if (!parsed.success || !limit("open", user.id).ok) return;
  const { kind, id } = parsed.data;

  try {
    const readable =
      kind === "note"
        ? await db.note.findFirst({ where: { id, OR: [ownNote(user.id), PUBLIC_NOTE] }, select: { id: true } })
        : await db.deck.findFirst({ where: { id, OR: [{ userId: user.id }, PUBLIC_DECK] }, select: { id: true } });
    if (!readable) return;

    const key = { userId_kind_itemId: { userId: user.id, kind, itemId: id } };
    await db.recentOpen.upsert({ where: key, create: { userId: user.id, kind, itemId: id }, update: { openedAt: new Date() } });

    // Keep the list short: drop anything older than the newest RECENT_KEEP.
    const cutoff = await db.recentOpen.findFirst({
      where: { userId: user.id, kind },
      orderBy: { openedAt: "desc" },
      skip: RECENT_KEEP,
      select: { openedAt: true },
    });
    if (cutoff) await db.recentOpen.deleteMany({ where: { userId: user.id, kind, openedAt: { lte: cutoff.openedAt } } });
  } catch {
    // Bookkeeping only.
  }
}

const goalSchema = z.coerce.number().int().min(GOAL_MIN).max(GOAL_MAX);

export async function setDailyGoal(value: number): Promise<ActionResult<{ dailyGoal: number }>> {
  const user = await requireUser();
  const rl = limit("profileUpdate", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = goalSchema.safeParse(value);
  if (!parsed.success) return { ok: false, error: `Choose a number from ${GOAL_MIN} to ${GOAL_MAX}.` };
  await db.user.update({ where: { id: user.id }, data: { dailyGoal: parsed.data } });
  revalidatePath("/dashboard");
  revalidatePath("/settings");
  return { ok: true, data: { dailyGoal: parsed.data } };
}
