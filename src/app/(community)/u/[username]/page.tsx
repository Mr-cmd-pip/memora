import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Search, Settings2 } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { PUBLIC_DECK, PUBLIC_NOTE } from "@/lib/community";
import { contributionStats, creatorSubjects } from "@/lib/profile";
import { deckFeedInclude, deckToFeed, noteFeedInclude, noteFeedOmit, noteToFeed, withSaved } from "@/lib/explore";
import { ProfileHeader } from "@/components/community/profile-header";
import { FeedGrid } from "@/components/community/feed-card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const userSelect = { id: true, name: true, username: true, bio: true, avatarVersion: true, createdAt: true } as const;

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const u = await db.user.findUnique({ where: { username: username.toLowerCase() }, select: { name: true, username: true } });
  return { title: u ? `${u.name} (@${u.username})` : "Not found" };
}

export default async function UserProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string; sort?: string }>;
}) {
  const [{ username }, { tab, sort: sortParam }] = await Promise.all([params, searchParams]);
  const viewer = await getCurrentUser();
  const profile = await db.user.findUnique({ where: { username: username.toLowerCase() }, select: userSelect });
  if (!profile) notFound();

  const active = tab === "decks" ? "decks" : "notes";
  const sort = sortParam === "rated" || sortParam === "popular" ? sortParam : "recent";
  const orderBy =
    sort === "rated"
      ? [{ ratingScore: "desc" as const }, { publishedAt: "desc" as const }]
      : sort === "popular"
        ? [{ saves: { _count: "desc" as const } }, { likes: { _count: "desc" as const } }, { publishedAt: "desc" as const }]
        : [{ publishedAt: "desc" as const }];
  const [stats, subjects, notes, decks] = await Promise.all([
    contributionStats(profile.id),
    creatorSubjects(profile.id),
    active === "notes"
      ? db.note.findMany({ where: { userId: profile.id, ...PUBLIC_NOTE }, include: noteFeedInclude, omit: noteFeedOmit, orderBy, take: 60 })
      : [],
    active === "decks" ? db.deck.findMany({ where: { userId: profile.id, ...PUBLIC_DECK }, include: deckFeedInclude, orderBy, take: 60 }) : [],
  ]);
  const tabHref = (t: string, srt = sort) => {
    const p = new URLSearchParams();
    if (t === "decks") p.set("tab", "decks");
    if (srt !== "recent") p.set("sort", srt);
    const q = p.toString();
    return `/u/${profile.username}${q ? `?${q}` : ""}`;
  };
  const items = await withSaved(active === "notes" ? notes.map(noteToFeed) : decks.map(deckToFeed), viewer?.id);
  const isSelf = viewer?.id === profile.id;

  return (
    <div className="animate-fade-up">
      <ProfileHeader
        user={profile}
        stats={stats}
        actions={
          <>
            {stats.notes + stats.decks > 0 && (
              <ButtonLink href={`/explore?author=${profile.username}`} variant="secondary">
                <Search className="h-4 w-4" aria-hidden /> Search their materials
              </ButtonLink>
            )}
            {isSelf && (
              <ButtonLink href="/profile" variant="secondary">
                <Settings2 className="h-4 w-4" aria-hidden /> Manage materials
              </ButtonLink>
            )}
          </>
        }
      />

      {subjects.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-medium text-ink-soft">Publishes in</h2>
          <ul className="flex flex-wrap gap-1.5">
            {subjects.map((s) => (
              <li key={s.subject}>
                <Link
                  href={`/explore?author=${profile.username}&subject=${encodeURIComponent(s.subject)}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-sm hover:border-accent hover:text-accent"
                >
                  {s.subject} <span className="text-xs text-muted tabular-nums">{s.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-8 mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <nav className="flex gap-1" aria-label="Public materials">
          {(
            [
              ["notes", `Notes (${stats.notes})`],
              ["decks", `Flashcards (${stats.decks})`],
            ] as const
          ).map(([value, label]) => (
            <Link
              key={value}
              href={tabHref(value)}
              aria-current={active === value ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
                active === value ? "border-accent text-accent" : "border-transparent text-muted hover:text-ink",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <nav className="mb-2 flex gap-3 text-sm" aria-label="Sort">
          {(
            [
              ["recent", "Newest"],
              ["popular", "Most saved"],
              ["rated", "Top rated"],
            ] as const
          ).map(([value, label]) => (
            <Link
              key={value}
              href={tabHref(active, value)}
              aria-current={sort === value ? "true" : undefined}
              className={sort === value ? "font-medium text-accent" : "text-muted hover:text-ink"}
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title={`No public ${active === "notes" ? "notes" : "flashcard decks"} yet`}
          description={isSelf ? "Publish something from your library to show it here." : undefined}
        />
      ) : (
        <FeedGrid items={items} hideAuthor viewer={viewer ? { id: viewer.id } : null} headingLevel={2} />
      )}
    </div>
  );
}
