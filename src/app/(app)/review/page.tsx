import type { Metadata } from "next";
import Link from "next/link";
import { Brain, CalendarCheck, Flame, Play, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { reviewQueue, studyableDeck } from "@/lib/review";
import { Card, EmptyState, MetaList, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { CORRECT, ColumnChart } from "@/components/charts/column-chart";
import { pluralize } from "@/lib/utils";
import { dueLabel } from "@/lib/srs";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage() {
  const user = await requireUser();
  const q = await reviewQueue(user.id);

  const [schedules, difficultCount] = await Promise.all([
    db.cardSchedule.findMany({
      where: { userId: user.id, card: { deck: studyableDeck(user.id) } },
      select: { dueAt: true, card: { select: { deckId: true, deck: { select: { title: true, userId: true } } } } },
    }),
    db.cardSchedule.count({
      where: { userId: user.id, card: { deck: studyableDeck(user.id) }, OR: [{ lapses: { gt: 0 } }, { lastRating: { lte: 2 } }] },
    }),
  ]);

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const forecast = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    return { d, count: 0 };
  });
  const byDeck = new Map<string, { title: string; own: boolean; due: number }>();
  for (const s of schedules) {
    const idx = Math.max(0, Math.round((new Date(s.dueAt.getFullYear(), s.dueAt.getMonth(), s.dueAt.getDate()).getTime() - today.getTime()) / 86400000));
    if (idx < 7) forecast[idx]!.count++;
    if (s.dueAt <= now) {
      const g = byDeck.get(s.card.deckId) ?? { title: s.card.deck.title, own: s.card.deck.userId === user.id, due: 0 };
      g.due++;
      byDeck.set(s.card.deckId, g);
    }
  }
  const next = schedules.filter((s) => s.dueAt > now).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0];
  const total = q.due.length + q.fresh.length;

  return (
    <div className="animate-fade-up space-y-6">
      <PageHeader
        title="Review"
        description="Spaced repetition schedules each card based on how well you knew it. Harder cards come back sooner."
      />

      {total === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-5 w-5" />}
          title={schedules.length ? "You're all caught up" : "Nothing to review yet"}
          description={
            schedules.length
              ? next
                ? `No cards are due. The next one is due ${dueLabel(next.dueAt)}.`
                : "No cards are due right now."
              : "Create a deck or study one, and cards will be scheduled for review here."
          }
          action={<ButtonLink href="/decks" variant="secondary">My flashcards</ButtonLink>}
        />
      ) : (
        <Card className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
              <Brain className="h-7 w-7" aria-hidden />
            </div>
            <div>
              <p className="text-2xl font-semibold tabular-nums">{pluralize(total, "card")} ready</p>
              <MetaList
                className="mt-1"
                items={[
                  `${q.dueTotal} due for review${q.dueTotal > q.due.length ? ` (${q.due.length} this session)` : ""}`,
                  `${q.fresh.length} new`,
                  "Hardest cards first",
                ]}
              />
            </div>
          </div>
          <ButtonLink href="/review/session" size="lg">
            <Play className="h-4 w-4" aria-hidden /> Start review
          </ButtonLink>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="p-5">
          <h2 className="text-base font-semibold">Upcoming reviews</h2>
          <p className="mb-4 text-sm text-muted">Cards due each day for the next week</p>
          <ColumnChart
            title="Cards due per day, next 7 days"
            series={[{ key: "due", label: "Cards due", color: CORRECT }]}
            height={120}
            columns={forecast.map((f, i) => ({
              label: i === 0 ? "Today" : f.d.toLocaleDateString("en", { weekday: "short" }),
              sublabel: i === 0 ? "Today (including overdue)" : f.d.toLocaleDateString("en", { weekday: "long", month: "short", day: "numeric" }),
              values: { due: f.count },
            }))}
          />
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-3 text-base font-semibold">Due by deck</h2>
            {byDeck.size === 0 ? (
              <p className="text-sm text-muted">No scheduled cards are due.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {[...byDeck].sort((a, b) => b[1].due - a[1].due).slice(0, 8).map(([id, g]) => (
                  <li key={id} className="flex items-center justify-between gap-3">
                    <Link href={`${g.own ? "/decks" : "/d"}/${id}/study?mode=review`} className="touch-pad truncate hover:text-accent">
                      {g.title}
                    </Link>
                    <span className="shrink-0 rounded-full bg-accent-soft px-2 text-xs font-medium text-accent tabular-nums">{g.due}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="p-5 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <Flame className="h-4 w-4 text-warning-ink" aria-hidden /> {pluralize(difficultCount, "difficult card")}
            </p>
            <p className="mt-1 text-muted">
              Missed or low-confidence cards. Open a deck and choose <span className="font-medium text-ink">Difficult cards</span> mode to drill them.
            </p>
          </Card>
          <Card className="p-5 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <Sparkles className="h-4 w-4 text-accent" aria-hidden /> Need more cards?
            </p>
            <p className="mt-1 text-muted">
              <Link href="/ai" className="touch text-accent underline underline-offset-2 hover:no-underline">Generate flashcards</Link> from your notes or a PDF.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
