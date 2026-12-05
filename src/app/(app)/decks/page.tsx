import type { Metadata } from "next";
import Link from "next/link";
import { Layers, Play, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { cn, pluralize, timeAgo } from "@/lib/utils";
import { VisibilityBadge } from "@/components/community/visibility-badge";

export const metadata: Metadata = { title: "Flashcards" };

const PAGE = 24;
const MAX_SHOWN = 480;

export default async function DecksPage({ searchParams }: { searchParams: Promise<{ subject?: string; n?: string }> }) {
  const user = await requireUser();
  const { subject, n } = await searchParams;
  // Most recently edited first, a page at a time; "Show more" asks for another page (up to MAX_SHOWN).
  const limit = Math.min(MAX_SHOWN, Math.max(PAGE, Math.floor(Number(n)) || PAGE));

  const [decks, subjectRows] = await Promise.all([
    db.deck.findMany({
      where: { userId: user.id, ...(subject !== undefined ? { subject } : {}) },
      orderBy: { updatedAt: "desc" },
      take: limit,
      include: {
        _count: { select: { cards: true } },
        studySessions: {
          where: { userId: user.id },
          orderBy: { completedAt: "desc" },
          take: 1,
          select: { knownCount: true, totalCards: true },
        },
      },
    }),
    db.deck.groupBy({ by: ["subject"], where: { userId: user.id }, _count: { _all: true }, orderBy: { subject: "asc" } }),
  ]);
  const total = subjectRows.reduce((sum, r) => sum + r._count._all, 0);
  const matching = subject === undefined ? total : (subjectRows.find((r) => r.subject === subject)?._count._all ?? 0);
  const hasMore = matching > decks.length;

  return (
    <>
      <PageHeader
        title="Flashcards"
        description={total ? pluralize(total, "deck") : undefined}
        actions={
          <ButtonLink href="/decks/new">
            <Plus className="h-4 w-4" aria-hidden /> New deck
          </ButtonLink>
        }
      />

      {total === 0 ? (
        <EmptyState
          icon={<Layers className="h-5 w-5" />}
          title="No decks yet"
          description="Create a deck of question-and-answer cards, then study it in flip-card mode."
          action={<ButtonLink href="/decks/new"><Plus className="h-4 w-4" aria-hidden /> Create a deck</ButtonLink>}
        />
      ) : (
        <>
          {subjectRows.length > 1 && (
            <nav className="-mx-1 mb-6 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Filter by subject">
              <Chip href="/decks" active={subject === undefined}>All <span className="text-muted">{total}</span></Chip>
              {subjectRows.map((r) => (
                <Chip key={r.subject} href={`/decks?subject=${encodeURIComponent(r.subject)}`} active={subject === r.subject}>
                  {r.subject || "No subject"} <span className="text-muted">{r._count._all}</span>
                </Chip>
              ))}
            </nav>
          )}
          {decks.length === 0 ? (
            <EmptyState title="No decks in this subject" action={<ButtonLink href="/decks" variant="secondary">Show all</ButtonLink>} />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[120rem]:grid-cols-4">
              {decks.map((deck) => {
                const last = deck.studySessions[0];
                const score = last ? Math.round((last.knownCount / last.totalCards) * 100) : null;
                return (
                  <Card key={deck.id} className="group relative flex flex-col p-4 pt-5 transition-colors hover:border-line-strong">
                    {/* A deck is a stack of index cards: the red rule on top, the next cards peeking out below. */}
                    <div aria-hidden className="absolute inset-x-0 top-0 h-0.5 rounded-t-xl bg-margin" />
                    <div aria-hidden className="absolute inset-x-3 -bottom-1.5 -z-10 h-3 rounded-b-xl border border-t-0 border-line-strong bg-surface" />
                    <Link href={`/decks/${deck.id}`} className="after:absolute after:inset-0">
                      <h2 className="line-clamp-2 text-read leading-snug font-semibold group-hover:text-accent">{deck.title}</h2>
                    </Link>
                    {deck.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{deck.description}</p>}
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-4 text-xs text-muted">
                      <VisibilityBadge visibility={deck.visibility} removed={!!deck.removedAt} />
                      {deck.subject && <Badge tone="accent">{deck.subject}</Badge>}
                      <span>{pluralize(deck._count.cards, "card")}</span>
                      {score !== null && <span>Last score {score}%</span>}
                      <span className="ml-auto">
                        {deck.lastStudiedAt ? `Studied ${timeAgo(deck.lastStudiedAt)}` : "Not studied yet"}
                      </span>
                    </div>
                    {deck._count.cards > 0 && (
                      <Link
                        href={`/decks/${deck.id}/study`}
                        className="touch-target relative z-10 mt-4 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line-strong text-sm font-medium text-ink hover:border-accent hover:bg-accent-soft hover:text-accent"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden /> Study
                      </Link>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
          {hasMore && (
            <div className="mt-6 flex justify-center">
              <Link
                href={`/decks?${subject === undefined ? "" : `subject=${encodeURIComponent(subject)}&`}n=${limit + PAGE}`}
                scroll={false}
                className="touch inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
              >
                Show more ({decks.length} of {matching})
              </Link>
            </div>
          )}
        </>
      )}
    </>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm whitespace-nowrap max-sm:min-h-10",
        active ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface text-ink-soft hover:border-line-strong",
      )}
    >
      {children}
    </Link>
  );
}
