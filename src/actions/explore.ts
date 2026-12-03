"use server";

import { z } from "zod";
import { CATEGORIES } from "@/lib/validation";
import { MAX_PAGE, PAGE_SIZE, searchExplore, SORTS, type FeedItem, type Sort } from "@/lib/explore";
import type { ActionResult } from "@/lib/validation";
import { limit, retryMessage } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";

const querySchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(["all", "notes", "decks"]).default("all"),
  subject: z.string().trim().max(80).optional(),
  category: z.enum(CATEGORIES as unknown as [string, ...string[]]).optional(),
  tag: z.string().trim().max(40).optional(),
  sort: z.enum(Object.keys(SORTS) as [Sort, ...Sort[]]).default("recent"),
  page: z.number().int().min(2).max(MAX_PAGE),
});

/**
 * "Load more" on Explore: returns only the items for the requested page.
 * Public content only, so it doesn't require signing in; it is rate limited per IP.
 */
export async function loadExplorePage(input: z.input<typeof querySchema>): Promise<ActionResult<{ items: FeedItem[]; hasMore: boolean }>> {
  const rl = limit("explore", await clientIp());
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "Too many requests") };
  const parsed = querySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid search" };
  const { page, ...q } = parsed.data;
  const res = await searchExplore({ ...q, q: q.q || undefined, subject: q.subject || undefined, tag: q.tag || undefined, page });
  return { ok: true, data: { items: res.items.slice((page - 1) * PAGE_SIZE), hasMore: res.hasMore } };
}
