import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, Play } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getOwnDeck } from "@/lib/decks";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, EmptyState, MetaList } from "@/components/ui/card";
import { VisibilityControl } from "@/components/community/visibility-control";
import { ContentActions } from "@/components/community/content-actions";
import type { Visibility } from "@/lib/validation";
import { Bookmark, Eye, GitFork, Heart } from "lucide-react";
import { formatDate, pluralize, timeAgo } from "@/lib/utils";
import { deckModeCounts, masteryBreakdown, scheduleStates } from "@/lib/review";
import { MODE_LABELS, parseMode } from "@/lib/srs";
import { MasteryBar } from "@/components/study/mastery";
import { StudyModeTabs } from "@/components/study/mode-tabs";
import { TrackOpen } from "@/components/track-open";
import { isShared } from "@/lib/community";

export const metadata: Metadata = { title: "Deck" };

export default async function DeckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const deck = await getOwnDeck(user.id, id);
  if (!deck) notFound();

  const [sessions, counts, modeCounts, states] = await Promise.all([
    db.studySession.findMany({
      where: { deckId: deck.id, userId: user.id },
      orderBy: { completedAt: "desc" },
      take: 5,
    }),
    db.deck.findUnique({
      where: { id: deck.id },
      select: { _count: { select: { likes: true, saves: true, views: true, copies: true } } },
    }),
    deckModeCounts(user.id, deck.id, deck.cards),
    scheduleStates(user.id, deck.cards.map((card) => card.id)),
  ]);
  const mastery = masteryBreakdown(deck.cards.map((card) => card.id), states);
  const c = counts?._count ?? { likes: 0, saves: 0, views: 0, copies: 0 };

  return (
    <div className="animate-fade-up">
      <TrackOpen kind="deck" id={deck.id} />
      <Link href="/decks" className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All decks
      </Link>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
        <VisibilityControl kind="deck" id={deck.id} initial={deck.visibility as Visibility} removed={!!deck.removedAt} />
        <div className="flex items-center gap-3 text-sm text-muted tabular-nums">
          <span className="inline-flex items-center gap-1" aria-label={`${c.likes} likes`}><Heart className="h-3.5 w-3.5" aria-hidden />{c.likes}</span>
          <span className="inline-flex items-center gap-1" aria-label={`${c.saves} saves`}><Bookmark className="h-3.5 w-3.5" aria-hidden />{c.saves}</span>
          <span className="inline-flex items-center gap-1" aria-label={`${c.views} views`}><Eye className="h-3.5 w-3.5" aria-hidden />{c.views}</span>
          {c.copies > 0 && <span className="inline-flex items-center gap-1" aria-label={`${c.copies} copies`}><GitFork className="h-3.5 w-3.5" aria-hidden />{c.copies}</span>}
        </div>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            {deck.category && <Badge>{deck.category}</Badge>}
            {deck.subject && <Badge tone="accent">{deck.subject}</Badge>}
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{deck.title}</h1>
          {deck.description && <p className="mt-2 max-w-2xl text-muted text-pretty">{deck.description}</p>}
          <MetaList
            className="mt-3"
            items={[pluralize(deck.cards.length, "card"), `Created ${formatDate(deck.createdAt)}`, deck.lastStudiedAt && `Studied ${timeAgo(deck.lastStudiedAt)}`]}
          />
          {deck.sourceAuthorName && (
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-muted">
              <GitFork className="h-3.5 w-3.5" aria-hidden /> Copied from “{deck.sourceTitle}” by {deck.sourceAuthorName}
              {deck.sourceDeckId && (
                <Link href={`/d/${deck.sourceDeckId}`} className="text-accent hover:underline">view original</Link>
              )}
            </p>
          )}
          {deck.tags.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-2 text-sm text-muted">
              {deck.tags.map((t) => <span key={t.tagId}>#{t.tag.name}</span>)}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <ContentActions kind="deck" id={deck.id} title={deck.title} sharePath={isShared(deck) ? `/d/${deck.id}` : undefined} />
          <ButtonLink href={`/decks/${deck.id}/edit`} variant="secondary">
            <Pencil className="h-4 w-4" aria-hidden /> Edit
          </ButtonLink>
          {deck.cards.length > 0 && (
            <ButtonLink href={`/decks/${deck.id}/study`}>
              <Play className="h-4 w-4" aria-hidden /> Study
            </ButtonLink>
          )}
        </div>
      </div>

      {deck.cards.length > 0 && (
        <>
          <section className="mt-6 rounded-xl border border-line bg-surface px-4 py-3" aria-labelledby="mastery-heading">
            <h2 id="mastery-heading" className="mb-2 text-sm font-semibold text-ink">Mastery</h2>
            <MasteryBar counts={mastery} />
          </section>
          <section className="mt-6" aria-label="Study modes">
            <StudyModeTabs base={`/decks/${deck.id}/study`} counts={modeCounts} />
          </section>
        </>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_16rem]">
        <section aria-labelledby="cards-heading">
          <h2 id="cards-heading" className="mb-3 text-lg font-semibold text-ink">Cards</h2>
          {deck.cards.length === 0 ? (
            <EmptyState
              title="This deck has no cards"
              description="Add question-and-answer cards to start studying."
              action={<ButtonLink href={`/decks/${deck.id}/edit`}>Add cards</ButtonLink>}
            />
          ) : (
            <ol className="space-y-2">
              {deck.cards.map((card, i) => (
                <li key={card.id}>
                  <Card className="grid gap-2 p-4 sm:grid-cols-[2rem_1fr_1fr] sm:gap-4">
                    <span className="text-sm text-muted tabular-nums">{i + 1}</span>
                    <p className="font-medium whitespace-pre-wrap">
                      {card.question}
                      {card.aiGenerated && <Badge tone="accent" className="ml-2 align-middle">AI</Badge>}
                    </p>
                    <p className="text-ink-soft whitespace-pre-wrap">{card.answer}</p>
                  </Card>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside aria-labelledby="history-heading">
          <h2 id="history-heading" className="mb-3 text-lg font-semibold text-ink">Recent sessions</h2>
          {sessions.length === 0 ? (
            <p className="text-sm text-muted">No study sessions yet.</p>
          ) : (
            <ul className="space-y-2">
              {sessions.map((s) => {
                const pct = Math.round((s.knownCount / s.totalCards) * 100);
                return (
                  <li key={s.id}>
                    <Card className="p-3">
                      <div className="flex items-baseline justify-between">
                        <span className="text-lg font-semibold tabular-nums">{pct}%</span>
                        <span className="text-xs text-muted">{MODE_LABELS[parseMode(s.mode)]} · {timeAgo(s.completedAt)}</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-warning-soft">
                        <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="mt-1.5 text-xs text-muted">
                        {s.knownCount} known, {s.practiceCount} to practice
                      </p>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
