import type { Metadata } from "next";
import Link from "next/link";
import { Bookmark, Compass } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { deckFeedInclude, deckToFeed, noteFeedInclude, noteFeedOmit, noteToFeed, type FeedItem } from "@/lib/explore";
import { FeedCard } from "@/components/community/feed-card";
import { UnsaveButton } from "@/components/community/unsave-button";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { cn, timeAgo } from "@/lib/utils";
import { isShared } from "@/lib/community";

export const metadata: Metadata = { title: "Saved Materials" };

const PAGE = 24;
const MAX_SHOWN = 480;

export default async function SavedPage({ searchParams }: { searchParams: Promise<{ type?: string; n?: string }> }) {
  const user = await requireUser();
  const { type, n } = await searchParams;
  // Newest first, a page at a time. "Show more" asks for another page (up to MAX_SHOWN).
  const limit = Math.min(MAX_SHOWN, Math.max(PAGE, Math.floor(Number(n)) || PAGE));
  const filter = type === "notes" || type === "decks" ? type : "all";

  const [noteSaves, deckSaves] = await Promise.all([
    filter === "decks"
      ? []
      : db.noteSave.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: limit + 1,
          include: { note: { include: noteFeedInclude, omit: noteFeedOmit } },
        }),
    filter === "notes"
      ? []
      : db.deckSave.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          take: limit + 1,
          include: { deck: { include: deckFeedInclude } },
        }),
  ]);

  // Items can become private after being saved; those are listed but not shown.
  type Entry = { savedAt: Date; item: FeedItem; available: boolean };
  const entries: Entry[] = [
    ...noteSaves.map((s) => ({
      savedAt: s.createdAt,
      item: noteToFeed(s.note),
      available: isShared(s.note) || (s.note.userId === user.id && !s.note.deletedAt),
    })),
    ...deckSaves.map((s) => ({
      savedAt: s.createdAt,
      item: deckToFeed(s.deck),
      available: isShared(s.deck) || s.deck.userId === user.id,
    })),
  ].sort((a, b) => b.savedAt.getTime() - a.savedAt.getTime());
  const hasMore = entries.length > limit;
  if (hasMore) entries.length = limit;

  return (
    <>
      <PageHeader title="Saved Materials" description="Notes and decks you've bookmarked from the community." />

      <nav className="mb-6 inline-flex rounded-lg bg-sunken p-0.5 text-sm font-medium" aria-label="Type">
        {(
          [
            ["all", "All", "/saved"],
            ["notes", "Notes", "/saved?type=notes"],
            ["decks", "Flashcards", "/saved?type=decks"],
          ] as const
        ).map(([v, label, href]) => (
          <Link
            key={v}
            href={href}
            aria-current={filter === v ? "page" : undefined}
            className={cn("rounded-md px-3 py-1.5 max-sm:py-2.5", filter === v ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink")}
          >
            {label}
          </Link>
        ))}
      </nav>

      {entries.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-5 w-5" />}
          title="Nothing saved yet"
          description="Bookmark any public note or deck to keep it here."
          action={
            <ButtonLink href="/explore">
              <Compass className="h-4 w-4" aria-hidden /> Explore
            </ButtonLink>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[120rem]:grid-cols-4">
          {entries.map(({ item, savedAt, available }) =>
            available ? (
              <div key={`${item.kind}:${item.id}`} className="flex flex-col">
                <FeedCard item={{ ...item, saved: true }} viewer={{ id: user.id }} headingLevel={2} />
                <div className="mt-1 flex items-center justify-between px-1 text-xs text-muted">
                  <span>Saved {timeAgo(savedAt)}</span>
                  <UnsaveButton kind={item.kind} id={item.id} />
                </div>
              </div>
            ) : (
              <Card key={`${item.kind}:${item.id}`} className="flex flex-col justify-between gap-3 border-dashed p-4">
                <div>
                  <p className="font-medium text-muted">No longer available</p>
                  <p className="mt-1 text-sm text-muted">The author stopped sharing this {item.kind}, or it was removed.</p>
                </div>
                <div className="flex justify-end">
                  <UnsaveButton kind={item.kind} id={item.id} />
                </div>
              </Card>
            ),
          )}
        </div>
      )}

      {hasMore && (
        <div className="mt-6 flex justify-center">
          <Link
            href={`/saved?${filter === "all" ? "" : `type=${filter}&`}n=${limit + PAGE}`}
            scroll={false}
            className="touch inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
          >
            Show more
          </Link>
        </div>
      )}
    </>
  );
}
