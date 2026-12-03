import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenText, Compass, Flame, Layers, Plus, Target, Timer, TrendingUp } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { NoteCard } from "@/components/notes/note-card";
import { cn, pluralize, timeAgo } from "@/lib/utils";
import { Brain, Sparkles } from "lucide-react";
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
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {greeting}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {streak > 0
              ? `You're on a ${pluralize(streak, "day")} study streak. Keep it going.`
              : "Pick up where you left off, or start something new."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/explore" variant="ghost">
            <Compass className="h-4 w-4" aria-hidden /> Explore
          </ButtonLink>
          <ButtonLink href="/ai" variant="ghost">
            <Sparkles className="h-4 w-4" aria-hidden /> AI Studio
          </ButtonLink>
          <ButtonLink href="/notes/new" variant="secondary">
            <Plus className="h-4 w-4" aria-hidden /> New note
          </ButtonLink>
          <ButtonLink href="/decks/new">
            <Plus className="h-4 w-4" aria-hidden /> New deck
          </ButtonLink>
        </div>
      </div>

      {due > 0 && (
        <Link
          href="/review"
          className="flex items-center gap-4 rounded-xl border border-accent/20 bg-accent-soft/40 px-4 py-3 transition-colors hover:bg-accent-soft/70"
        >
          <Brain className="h-6 w-6 shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{pluralize(due, "card")} due for review</span>
            <span className="block text-sm text-muted">Spaced repetition picks the cards you&apos;re most likely to forget.</span>
          </span>
          <span className="shrink-0 text-sm font-medium text-accent">Review now →</span>
        </Link>
      )}

      {/* Totals */}
      <section aria-label="Overview" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={BookOpenText} label="Notes" value={noteCount} href="/notes" />
        <StatTile icon={Layers} label="Flashcard decks" value={deckCount} sub={pluralize(cardCount, "card")} href="/decks" />
        <StatTile icon={Target} label="Cards reviewed" value={reviewed} sub={pluralize(sessions, "session")} />
        <StatTile
          icon={TrendingUp}
          label="Accuracy"
          value={accuracy === null ? "—" : `${accuracy}%`}
          sub={accuracy === null ? "No sessions yet" : `${known} known`}
        />
      </section>

      {/* Study activity */}
      <section aria-labelledby="activity-heading">
        <Card className="grid gap-6 p-5 sm:grid-cols-[1fr_auto] sm:p-6">
          <div>
            <h2 id="activity-heading" className="font-medium">This week</h2>
            <p className="text-sm text-muted">{pluralize(weekTotal, "card")} reviewed in the last 7 days</p>
            <div className="mt-5 flex h-28 items-end gap-2" role="img" aria-label={`Cards reviewed per day: ${week.map((w) => `${w.label} ${w.count}`).join(", ")}`}>
              {week.map((w, i) => (
                <div key={w.key} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-[11px] text-muted tabular-nums">{w.count || ""}</span>
                  <div
                    className={cn("w-full max-w-10 rounded-md", w.count ? "bg-accent" : "bg-stone-200", i === 6 && w.count && "bg-accent-hover")}
                    style={{ height: `${Math.max((w.count / weekMax) * 72, 4)}px` }}
                  />
                  <span className={cn("text-xs", i === 6 ? "font-medium text-ink" : "text-muted")}>{w.label}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex gap-6 border-t border-line pt-5 sm:flex-col sm:justify-center sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
            <MiniStat icon={Flame} label="Day streak" value={streak} />
            <MiniStat icon={Timer} label="Minutes studied" value={minutes} />
          </div>
        </Card>
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        {/* Recently studied decks */}
        <section aria-labelledby="recent-decks-heading">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="recent-decks-heading" className="font-medium">Recently studied</h2>
            <Link href="/decks" className="text-sm text-accent hover:underline">All decks</Link>
          </div>
          {recentDecks.length === 0 ? (
            <EmptyState
              icon={<Layers className="h-5 w-5" />}
              title={deckCount ? "No study sessions yet" : "No decks yet"}
              description={deckCount ? "Open a deck and hit Study to start tracking progress." : "Create a deck of flashcards to start studying."}
              action={
                <ButtonLink href={deckCount ? "/decks" : "/decks/new"} variant="secondary" size="sm">
                  {deckCount ? "Browse decks" : "Create a deck"}
                </ButtonLink>
              }
            />
          ) : (
            <ul className="space-y-2">
              {recentDecks.map((sess) => {
                const deck = sess.deck;
                const own = deck.userId === user.id;
                const pct = Math.round((sess.knownCount / sess.totalCards) * 100);
                return (
                  <li key={deck.id}>
                    <Card className="flex items-center gap-4 p-4">
                      <div className="min-w-0 flex-1">
                        <Link href={own ? `/decks/${deck.id}` : `/d/${deck.id}`} className="font-medium hover:text-accent">
                          <span className="line-clamp-1">{deck.title}</span>
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                          {deck.subject && <Badge tone="accent">{deck.subject}</Badge>}
                          {!own && <span>by @{deck.user.username}</span>}
                          <span>{pluralize(deck._count.cards, "card")}</span>
                          <span>· {timeAgo(sess.completedAt)}</span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200" aria-label={`Last score ${pct}%`}>
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <ButtonLink href={own ? `/decks/${deck.id}/study` : `/d/${deck.id}/study`} size="sm" variant="secondary">
                        Study
                      </ButtonLink>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recent notes */}
        <section aria-labelledby="recent-notes-heading">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="recent-notes-heading" className="font-medium">Recent notes</h2>
            <Link href="/notes" className="text-sm text-accent hover:underline">All notes</Link>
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

function StatTile({
  icon: Icon,
  label,
  value,
  sub,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
  sub?: string;
  href?: string;
}) {
  const body = (
    <Card className={cn("h-full p-4 sm:p-5", href && "transition-shadow hover:shadow-md")}>
      <div className="flex items-center gap-2 text-sm text-muted">
        <Icon className="h-4 w-4" aria-hidden /> {label}
      </div>
      <div className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </Card>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

function MiniStat({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: number }) {
  return (
    <div className="flex items-center gap-3">
      <div className="rounded-lg bg-accent-soft p-2 text-accent">
        <Icon className="h-4 w-4" aria-hidden />
      </div>
      <div>
        <div className="text-xl font-semibold tabular-nums">{value}</div>
        <div className="text-xs text-muted">{label}</div>
      </div>
    </div>
  );
}
