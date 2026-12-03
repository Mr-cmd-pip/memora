"use client";

import { useState, useTransition } from "react";
import { loadExplorePage } from "@/actions/explore";
import type { FeedItem } from "@/lib/explore";
import { FeedGrid } from "./feed-card";
import { ButtonLink } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

type Query = { q?: string; type: "all" | "notes" | "decks"; subject?: string; category?: string; tag?: string; sort: string };

/**
 * Appends further Explore pages below the server-rendered first results.
 * The button is a real link to ?page=N+1, so it still works without JavaScript;
 * with JavaScript it fetches only the next page and keeps the URL in step.
 */
export function ExploreMore({
  query,
  page: initialPage,
  hasMore: initialHasMore,
  seen,
  baseHref,
}: {
  query: Query;
  page: number;
  hasMore: boolean;
  /** Keys (kind:id) already on screen, so shifting results never show twice. */
  seen: string[];
  /** The current Explore URL without a page parameter. */
  baseHref: string;
}) {
  const nextHref = (n: number) => `${baseHref}${baseHref.includes("?") ? "&" : "?"}page=${n}`;
  const [items, setItems] = useState<FeedItem[]>([]);
  const [page, setPage] = useState(initialPage);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function loadMore(e: React.MouseEvent) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    const next = page + 1;
    start(async () => {
      const res = await loadExplorePage({ ...query, sort: query.sort as never, category: query.category as never, page: next });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const known = new Set([...seen, ...items.map((i) => `${i.kind}:${i.id}`)]);
      setItems((prev) => [...prev, ...res.data.items.filter((i) => !known.has(`${i.kind}:${i.id}`))]);
      setPage(next);
      setHasMore(res.data.hasMore);
      // Keep the URL shareable/reloadable without triggering a navigation.
      window.history.replaceState(window.history.state, "", nextHref(next));
    });
  }

  return (
    <>
      {items.length > 0 && (
        <div className="mt-4">
          <FeedGrid items={items} />
        </div>
      )}
      <div className="mt-6 flex flex-col items-center gap-2" aria-live="polite">
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        {hasMore ? (
          <ButtonLink href={nextHref(page + 1)} variant="secondary" scroll={false} onClick={loadMore} aria-busy={pending}>
            {pending && <Spinner className="h-4 w-4" />}
            {pending ? "Loading…" : "Load more"}
          </ButtonLink>
        ) : (
          page > 1 && <p className="text-sm text-muted">You&apos;ve reached the end.</p>
        )}
      </div>
    </>
  );
}
