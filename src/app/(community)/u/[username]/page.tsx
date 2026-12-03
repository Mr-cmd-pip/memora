import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Settings2 } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { PUBLIC_DECK, PUBLIC_NOTE } from "@/lib/community";
import { contributionStats } from "@/lib/profile";
import { deckFeedInclude, deckToFeed, noteFeedInclude, noteFeedOmit, noteToFeed } from "@/lib/explore";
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
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ username }, { tab }] = await Promise.all([params, searchParams]);
  const viewer = await getCurrentUser();
  const profile = await db.user.findUnique({ where: { username: username.toLowerCase() }, select: userSelect });
  if (!profile) notFound();

  const active = tab === "decks" ? "decks" : "notes";
  const [stats, notes, decks] = await Promise.all([
    contributionStats(profile.id),
    active === "notes"
      ? db.note.findMany({ where: { userId: profile.id, ...PUBLIC_NOTE }, include: noteFeedInclude, omit: noteFeedOmit, orderBy: { publishedAt: "desc" }, take: 60 })
      : [],
    active === "decks"
      ? db.deck.findMany({ where: { userId: profile.id, ...PUBLIC_DECK }, include: deckFeedInclude, orderBy: { publishedAt: "desc" }, take: 60 })
      : [],
  ]);
  const items = active === "notes" ? notes.map(noteToFeed) : decks.map(deckToFeed);
  const isSelf = viewer?.id === profile.id;

  return (
    <div className="animate-fade-up">
      <ProfileHeader
        user={profile}
        stats={stats}
        actions={
          isSelf ? (
            <ButtonLink href="/profile" variant="secondary">
              <Settings2 className="h-4 w-4" aria-hidden /> Manage materials
            </ButtonLink>
          ) : undefined
        }
      />

      <nav className="mt-8 mb-5 flex gap-1 border-b border-line" aria-label="Public materials">
        {(
          [
            ["notes", `Notes (${stats.notes})`],
            ["decks", `Flashcards (${stats.decks})`],
          ] as const
        ).map(([value, label]) => (
          <Link
            key={value}
            href={value === "notes" ? `/u/${profile.username}` : `/u/${profile.username}?tab=decks`}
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

      {items.length === 0 ? (
        <EmptyState
          title={`No public ${active === "notes" ? "notes" : "flashcard decks"} yet`}
          description={isSelf ? "Publish something from your library to show it here." : undefined}
        />
      ) : (
        <FeedGrid items={items} hideAuthor />
      )}
    </div>
  );
}
