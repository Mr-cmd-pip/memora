import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GitFork, Pencil, Play } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { authorSelect, isListed, isShared, readableDeck, recordView, viewerState } from "@/lib/community";
import { isAdmin } from "@/lib/admin";
import { OwnerBanner } from "@/components/community/owner-banner";
import { RatingControl } from "@/components/community/rating";
import { ModerationActions } from "@/components/admin/moderation-actions";
import { Badge, Card, MetaList } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { AuthorLink } from "@/components/community/author-link";
import { LikeButton, SaveButton, ViewCount } from "@/components/community/engagement";
import { ShareButton } from "@/components/community/share-button";
import { ReportButton } from "@/components/community/report-button";
import { DuplicateDeckButton } from "@/components/community/duplicate-deck-button";
import { formatDate, pluralize } from "@/lib/utils";
import { deckModeCounts, masteryBreakdown, scheduleStates } from "@/lib/review";
import { MasteryBar } from "@/components/study/mastery";
import { StudyModeTabs } from "@/components/study/mode-tabs";
import { TrackOpen } from "@/components/track-open";

async function load(id: string, viewerId?: string) {
  return db.deck.findFirst({
    where: readableDeck(id, viewerId),
    include: {
      user: authorSelect,
      cards: { orderBy: { position: "asc" } },
      tags: { include: { tag: true }, orderBy: { tag: { name: "asc" } } },
      sourceAuthor: { select: { username: true } },
      sourceDeck: { select: { id: true, visibility: true, removedAt: true } },
      _count: { select: { likes: true, saves: true, views: true, copies: true, reports: { where: { status: "OPEN" } } } },
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const deck = await load(id, user?.id);
  if (!deck) return { title: "Not found" };
  // Unlisted, private and removed decks are never indexed by search engines.
  return { title: deck.title, description: deck.description || undefined, ...(isListed(deck) ? {} : { robots: { index: false, follow: false } }) };
}

export default async function PublicDeckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const deck = await load(id, user?.id);
  if (!deck) notFound();

  const isOwner = deck.userId === user?.id;
  const isPublic = isShared(deck);
  const admin = isAdmin(user);
  await recordView("deck", deck.id, deck.userId, user?.id);
  const state = await viewerState("deck", deck.id, user?.id);

  return (
    <div className="animate-fade-up">
      {user && <TrackOpen kind="deck" id={deck.id} />}
      {isOwner && <OwnerBanner kind="deck" id={deck.id} visibility={deck.visibility} removed={!!deck.removedAt} />}
      {admin && !isOwner && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-sunken px-4 py-2.5 text-sm">
          <span className="font-medium text-ink-soft">Moderation</span>
          <ModerationActions kind="deck" id={deck.id} removed={!!deck.removedAt} featured={!!deck.featuredAt} listed={isListed(deck)} openReports={deck._count.reports} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {deck.category && <Link href={`/explore?category=${encodeURIComponent(deck.category)}`}><Badge>{deck.category}</Badge></Link>}
        {deck.subject && <Link href={`/explore?subject=${encodeURIComponent(deck.subject)}`}><Badge tone="accent">{deck.subject}</Badge></Link>}
      </div>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{deck.title}</h1>
      {deck.description && <p className="mt-2 max-w-2xl text-muted text-pretty">{deck.description}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <AuthorLink author={deck.user} size="md" />
        <MetaList
          items={[
            pluralize(deck.cards.length, "card"),
            deck.publishedAt ? `Published ${formatDate(deck.publishedAt)}` : `Created ${formatDate(deck.createdAt)}`,
            `Updated ${formatDate(deck.updatedAt)}`,
            deck._count.copies > 0 && `Copied ${pluralize(deck._count.copies, "time")}`,
          ]}
        />
      </div>

      {deck.sourceAuthorName && (
        <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted">
          <GitFork className="h-3.5 w-3.5" aria-hidden />
          Based on{" "}
          {/* Link the original only while it's listed: a public copy mustn't reveal an unlisted deck's address. */}
          {deck.sourceDeck && isListed(deck.sourceDeck) ? (
            <Link href={`/d/${deck.sourceDeck.id}`} className="font-medium text-ink hover:text-accent">“{deck.sourceTitle}”</Link>
          ) : (
            <span className="font-medium text-ink">“{deck.sourceTitle}”</span>
          )}{" "}
          by{" "}
          {deck.sourceAuthor ? (
            <Link href={`/u/${deck.sourceAuthor.username}`} className="hover:text-accent">{deck.sourceAuthorName}</Link>
          ) : (
            deck.sourceAuthorName
          )}
        </p>
      )}

      <div className="mt-4">
        <RatingControl
          kind="deck"
          id={deck.id}
          initialCount={deck.ratingCount}
          initialAverage={deck.ratingCount ? deck.ratingSum / deck.ratingCount : 0}
          initialRating={state.rating}
          signedIn={!!user}
          canRate={isPublic && !isOwner}
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {deck.cards.length > 0 && (
          <ButtonLink href={`/d/${deck.id}/study`}>
            <Play className="h-4 w-4" aria-hidden /> Study
          </ButtonLink>
        )}
        {!isOwner && isPublic && <DuplicateDeckButton id={deck.id} signedIn={!!user} />}
        {isOwner && (
          <ButtonLink href={`/decks/${deck.id}/edit`} variant="secondary">
            <Pencil className="h-4 w-4" aria-hidden /> Edit
          </ButtonLink>
        )}
        {isPublic && <ShareButton path={`/d/${deck.id}`} title={deck.title} />}
        <div className="flex items-center gap-2 sm:ml-auto">
          <LikeButton kind="deck" id={deck.id} initialLiked={state.liked} initialCount={deck._count.likes} signedIn={!!user} disabled={!isPublic} />
          <SaveButton kind="deck" id={deck.id} initialSaved={state.saved} initialCount={deck._count.saves} signedIn={!!user} disabled={!isPublic} />
          <ViewCount count={deck._count.views} />
        </div>
      </div>

      {user && deck.cards.length > 0 && (
        <section className="mt-6" aria-label="Study modes">
          <div className="mb-4 rounded-xl border border-line bg-surface px-4 py-3">
            <h2 className="mb-2 text-sm font-semibold text-ink">Your mastery</h2>
            <MasteryBar counts={masteryBreakdown(deck.cards.map((c) => c.id), await scheduleStates(user.id, deck.cards.map((c) => c.id)))} />
          </div>
          <StudyModeTabs base={`/d/${deck.id}/study`} counts={await deckModeCounts(user.id, deck.id, deck.cards)} />
          <p className="mt-2 text-xs text-muted">Your progress and review schedule are saved to your account only.</p>
        </section>
      )}

      <section className="mt-8" aria-labelledby="preview-heading">
        <h2 id="preview-heading" className="mb-3 text-lg font-semibold text-ink">Cards</h2>
        <ol className="space-y-2">
          {deck.cards.map((card, i) => (
            <li key={card.id}>
              <Card className="grid gap-2 p-4 sm:grid-cols-[2rem_1fr_1fr] sm:gap-4">
                <span className="text-sm text-muted tabular-nums">{i + 1}</span>
                <p className="font-medium whitespace-pre-wrap">{card.question}</p>
                <p className="text-ink-soft whitespace-pre-wrap">{card.answer}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-sm">
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted">
          {deck.tags.map(({ tag }) => (
            <Link key={tag.id} href={`/explore?tag=${encodeURIComponent(tag.name)}`} className="hover:text-accent">#{tag.name}</Link>
          ))}
        </div>
        {!isOwner && isPublic && <ReportButton kind="deck" id={deck.id} signedIn={!!user} alreadyReported={state.reported} />}
      </footer>
    </div>
  );
}
