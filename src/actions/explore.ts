"use server";

import { z } from "zod";
import { CATEGORIES } from "@/lib/validation";
import { MAX_PAGE, PAGE_SIZE, PERIODS, preview, searchExplore, SORTS, withSaved, type FeedItem, type Period, type Preview, type Sort } from "@/lib/explore";
import { MIN_RATING_FILTERS } from "@/lib/ratings";
import type { ActionResult } from "@/lib/validation";
import { limit, retryMessage } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { getCurrentUser } from "@/lib/auth";

const filtersSchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(["all", "notes", "decks"]).default("all"),
  subject: z.string().trim().max(80).optional(),
  category: z.enum(CATEGORIES as unknown as [string, ...string[]]).optional(),
  tag: z.string().trim().max(40).optional(),
  author: z.string().trim().max(40).optional(),
  period: z.enum(Object.keys(PERIODS) as [Period, ...Period[]]).optional(),
  minRating: z.union(MIN_RATING_FILTERS.map((n) => z.literal(n)) as unknown as [z.ZodLiteral<3>, z.ZodLiteral<4>]).optional(),
  sort: z.enum(Object.keys(SORTS) as [Sort, ...Sort[]]).default("recent"),
});
const querySchema = filtersSchema.extend({ page: z.number().int().min(2).max(MAX_PAGE) });

/**
 * "Load more" on Explore: returns only the items for the requested page, with the same filters
 * as the first page. Public content only, so it doesn't require signing in; rate limited per IP.
 */
export async function loadExplorePage(input: z.input<typeof querySchema>): Promise<ActionResult<{ items: FeedItem[]; hasMore: boolean }>> {
  const rl = limit("explore", await clientIp());
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "Too many requests") };
  const parsed = querySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid search" };
  const { page, ...q } = parsed.data;
  const res = await searchExplore({
    ...q,
    q: q.q || undefined,
    subject: q.subject || undefined,
    tag: q.tag || undefined,
    author: q.author || undefined,
    page,
  });
  const user = await getCurrentUser();
  const items = await withSaved(res.items.slice((page - 1) * PAGE_SIZE), user?.id);
  return { ok: true, data: { items, hasMore: res.hasMore } };
}

/** A quick look at a note or deck from a list, without leaving the page. Shared items only. */
export async function loadPreview(kind: "note" | "deck", id: string): Promise<ActionResult<{ preview: Preview }>> {
  const rl = limit("explore", await clientIp());
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "Too many requests") };
  if ((kind !== "note" && kind !== "deck") || typeof id !== "string" || id.length > 64) return { ok: false, error: "Invalid item" };
  const item = await preview(kind, id);
  return item ? { ok: true, data: { preview: item } } : { ok: false, error: "This item isn't available any more." };
}
