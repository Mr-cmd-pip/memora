import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenText, Flame, Layers, Plus, Target, Timer, TrendingUp } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, EmptyState, Stat, StatStrip } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { NoteCard } from "@/components/notes/note-card";
import { cn, pluralize, timeAgo } from "@/lib/utils";
import { Brain } from "lucide-react";
import { dueCount } from "@/lib/review";
import { studyStreak } from "@/lib/analytics";

export const metadata: Metadata = { title: "Dashboard" };

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export default async function DashboardPage() {
  const user = await requireUser();
  const since = new Date();
  since.setDate(since.getDate() - 6);
  since.setHours(0, 0, 0, 0);

  const [noteCount, deckCount, cardCount, recentNotes, recentSessions, totals, sessionDates, weekSessions, due] =
    await Promise.all([
      db.note.count({ where: { userId: user.id } }),
      db.deck.count({ where: { userId: user.id } }),
      db.card.count({ where: { deck: { userId: user.id } } }),
      db.note.findMany({
        where: { userId: user.id },
        orderBy: { updatedAt: "desc" },
        take: 4,
        include: { tags: { include: { tag: true } } },
        omit: { content: true },
      }),
      // Recently studied = this user's own sessions, including public decks by others.
      db.studySession.findMany({
        where: { userId: user.id, deck: { OR: [{ userId: user.id }, { visibility: "PUBLIC" }] } },
        orderBy: { completedAt: "desc" },
        take: 40,
        include: {
          deck: {
            select: {
              id: true,
              title: true,
              subject: true,
              userId: true,
              user: { select: { username: true } },
              _count: { select: { cards: true } },
            },
          },
        },
      }),
      db.studySession.aggregate({
        where: { userId: user.id },
        _count: { _all: true },
        _sum: { totalCards: true, knownCount: true, durationSec: true },
      }),
      db.studySession.findMany({
        where: { userId: user.id },
        select: { completedAt: true },
        orderBy: { completedAt: "desc" },
        take: 400,
      }),
      db.studySession.findMany({
        where: { userId: user.id, completedAt: { gte: since } },
        select: { completedAt: true, totalCards: true },
      }),
      dueCount(user.id),
    ]);

  type Recent = (typeof recentSessions)[number] & { deck: NonNullable<(typeof recentSessions)[number]["deck"]> };
  const recentDecks: Recent[] = [];
  for (const sess of recentSessions) {
    if (recentDecks.length === 4) break;
    if (sess.deck && !recentDecks.some((r) => r.deckId === sess.deckId)) recentDecks.push(sess as Recent);
  }

  const sessions = totals._count._all;
  const reviewed = totals._sum.totalCards ?? 0;
  const known = totals._sum.knownCount ?? 0;
  const accuracy = reviewed ? Math.round((known / reviewed) * 100) : null;
  const minutes = Math.round((totals._sum.durationSec ?? 0) / 60);
  const streak = studyStreak(sessionDates.map((s) => s.completedAt));

  // Cards reviewed per day, last 7 days.
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(since);
    d.setDate(since.getDate() + i);
    return { key: dayKey(d), label: d.toLocaleDateString("en", { weekday: "short" }), count: 0 };
  });
  for (const s of weekSessions) {
    const day = week.find((w) => w.key === dayKey(s.completedAt));
    if (day) day.count += s.totalCards;
  }
  const weekMax = Math.max(...week.map((w) => w.count), 1);
  const weekTotal = week.reduce((n, w) => n + w.count, 0);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const firstName = user.name.split(" ")[0];

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl leading-tight font-semibold sm:text-3xl">
            {greeting}, {firstName}
          </h1>
          <p className="mt-1.5 text-muted">
            {streak > 0
              ? `You're on a ${pluralize(streak, "day")} study streak. Keep it going.`
              : "Pick up where you left off, or start something new."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/notes/new" variant="secondary">
            <Plus className="h-4 w-4" aria-hidden /> New note
          </ButtonLink>
          <ButtonLink href="/decks/new">
            <Plus className="h-4 w-4" aria-hidden /> New deck
          </ButtonLink>
        </div>
      </div>

      {due > 0 && (
        <section
          aria-label="Due for review"
          className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-6"
        >
          <div className="flex items-start gap-4">
            <Brain className="mt-0.5 h-6 w-6 shrink-0 text-accent" aria-hidden />
            <div>
              <p className="text-lg font-semibold text-ink">
                <mark className="rounded-sm bg-highlight px-1 text-on-highlight">{pluralize(due, "card")}</mark> due for review
              </p>
              <p className="mt-0.5 text-sm text-muted">These are the cards you&apos;re most likely to forget next.</p>
            </div>
          </div>
          <ButtonLink href="/review/session" size="lg" className="shrink-0">
            Start review
          </ButtonLink>
        </section>
      )}

      <StatStrip label="Overview">
        <Stat icon={BookOpenText} label="Notes" value={noteCount} href="/notes" />
        <Stat icon={Layers} label="Flashcard decks" value={deckCount} sub={pluralize(cardCount, "card")} href="/decks" />
        <Stat icon={Target} label="Cards reviewed" value={reviewed} sub={pluralize(sessions, "session")} />
        <Stat
          icon={TrendingUp}
          label="Accuracy"
          value={accuracy === null ? "None yet" : `${accuracy}%`}
          sub={accuracy === null ? "Study a deck to see it" : `${known} known`}
        />
      </StatStrip>

      {/* Study activity */}
      <section aria-labelledby="activity-heading">
        <Card className="grid gap-6 p-5 sm:grid-cols-[1fr_auto] sm:p-6">
          <div>
            <h2 id="activity-heading" className="text-lg font-semibold">This week</h2>
            <p className="text-sm text-muted">{pluralize(weekTotal, "card")} reviewed in the last 7 days</p>
            <div className="mt-5 flex h-28 items-end gap-2" role="img" aria-label={`Cards reviewed per day: ${week.map((w) => `${w.label} ${w.count}`).join(", ")}`}>
              {week.map((w, i) => (
                <div key={w.key} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-2xs text-muted tabular-nums">{w.count || ""}</span>
                  <div
                    className={cn("w-full max-w-10 rounded-t-[4px]", w.count ? (i === 6 ? "bg-accent" : "bg-accent/75") : "bg-line")}
                    style={{ height: `${Math.max((w.count / weekMax) * 72, 2)}px` }}
                  />
                  <span className={cn("text-xs", i === 6 ? "font-semibold text-ink" : "text-muted")}>{i === 6 ? "Today" : w.label}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex gap-8 border-t border-line pt-5 sm:flex-col sm:justify-center sm:gap-6 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-8">
            <MiniStat icon={Flame} label="Day streak" value={streak} />
            <MiniStat icon={Timer} label="Minutes studied" value={minutes} />
          </div>
        </Card>
      </section>

      <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        {/* Recently studied decks */}
        <section aria-labelledby="recent-decks-heading">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="recent-decks-heading" className="text-lg font-semibold">Recently studied</h2>
            <Link href="/decks" className="text-sm font-medium text-accent hover:underline">All decks</Link>
          </div>
          {recentDecks.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-5 w-5" />}
              title={deckCount ? "No study sessions yet" : "No decks yet"}
              description={deckCount ? "Open a deck and choose Study to start tracking progress." : "Create a deck of flashcards to start studying."}
              action={
                <ButtonLink href={deckCount ? "/decks" : "/decks/new"} variant="secondary" size="sm">
                  {deckCount ? "Browse decks" : "Create a deck"}
                </ButtonLink>
              }
            />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
              {recentDecks.map((sess) => {
                const deck = sess.deck;
                const own = deck.userId === user.id;
                const pct = Math.round((sess.knownCount / sess.totalCards) * 100);
                return (
                  <li key={deck.id} className="flex items-center gap-4 p-4">
                    <div className="min-w-0 flex-1">
                      <Link href={own ? `/decks/${deck.id}` : `/d/${deck.id}`} className="font-semibold hover:text-accent">
                        <span className="line-clamp-1">{deck.title}</span>
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        {deck.subject && <Badge tone="accent">{deck.subject}</Badge>}
                        {!own && <span>by @{deck.user.username}</span>}
                        <span>{pluralize(deck._count.cards, "card")}</span>
                        <span>{timeAgo(sess.completedAt)}</span>
                      </div>
                      <div className="mt-2.5 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken">
                          <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs font-medium text-ink-soft tabular-nums">{pct}% known</span>
                      </div>
                    </div>
                    <ButtonLink href={own ? `/decks/${deck.id}/study` : `/d/${deck.id}/study`} size="sm" variant="secondary">
                      Study
                    </ButtonLink>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recent notes */}
        <section aria-labelledby="recent-notes-heading">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="recent-notes-heading" className="text-lg font-semibold">Recent notes</h2>
            <Link href="/notes" className="text-sm font-medium text-accent hover:underline">All notes</Link>
          </div>
          {recentNotes.length === 0 ? (
            <EmptyState
              icon={<BookOpenText className="h-5 w-5" />}
              title="No notes yet"
              description="Capture what you're learning in a Markdown note."
              action={<ButtonLink href="/notes/new" variant="secondary" size="sm">Write a note</ButtonLink>}
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {recentNotes.map((n) => (
                <NoteCard key={n.id} note={{ ...n, tags: n.tags.map((t) => t.tag.name) }} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function MiniStat({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number }) {
  return (
    <div className="flex items-center gap-3">
      <Icon className="h-5 w-5 text-muted" aria-hidden />
      <div>
        <div className="font-display text-xl font-semibold tabular-nums">{value}</div>
        <div className="text-xs text-muted">{label}</div>
      </div>
    </div>
  );
}
