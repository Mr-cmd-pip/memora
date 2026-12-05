import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Brain, CheckCircle2, Flame, Layers, Lightbulb, Timer, Trophy, XCircle } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getAnalytics } from "@/lib/analytics";
import { userTimeZone } from "@/lib/user-time";
import { RATING_LABELS, type Rating } from "@/lib/srs";
import { Card, EmptyState, PageHeader, Stat, StatStrip } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { AccuracyBar, CORRECT, ColumnChart, INCORRECT } from "@/components/charts/column-chart";
import { pluralize, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Analytics" };

const SERIES = [
  { key: "correct", label: "Correct", color: CORRECT },
  { key: "incorrect", label: "Incorrect", color: INCORRECT },
];

export default async function AnalyticsPage() {
  const user = await requireUser();
  const a = await getAnalytics(user.id, await userTimeZone());
  const t = a.totals;

  if (t.sessions === 0 && a.srs.tracked === 0) {
    return (
      <div className="animate-fade-up">
        <PageHeader title="Learning analytics" description="Your study activity, accuracy and progress." />
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No study activity yet"
          description="Finish a study session and your sessions, accuracy, streaks and progress will show up here."
          action={<ButtonLink href="/decks">Study a deck</ButtonLink>}
        />
      </div>
    );
  }

  const dailyCards = a.daily.reduce((n, d) => n + d.correct + d.incorrect, 0);
  const weeklyCards = a.weekly.reduce((n, d) => n + d.correct + d.incorrect, 0);
  const ratingTotal = a.srs.ratings.reduce((n, r) => n + r, 0);

  return (
    <div className="animate-fade-up space-y-8">
      <PageHeader
        title="Learning analytics"
        description="Your study activity, accuracy and progress."
        actions={
          a.srs.due > 0 ? (
            <ButtonLink href="/review">
              <Brain className="h-4 w-4" aria-hidden /> Review {a.srs.due} due
            </ButtonLink>
          ) : undefined
        }
      />

      <StatStrip label="Totals">
        <Stat icon={Layers} label="Study sessions" value={t.sessions.toLocaleString("en-US")} sub={`${t.minutes} min studied`} />
        <Stat icon={Trophy} label="Cards reviewed" value={t.reviewed.toLocaleString("en-US")} sub={t.accuracy !== null ? `${t.accuracy}% correct` : "No score yet"} />
        <Stat icon={Flame} label="Current streak" value={pluralize(a.streak, "day")} sub={`Longest ${pluralize(a.longest, "day")}`} />
        <Stat icon={Timer} label="Days studied" value={a.activeDays.toLocaleString("en-US")} sub={`${a.srs.tracked} cards on a review schedule`} />
      </StatStrip>

      <section aria-labelledby="responses-heading">
        <Card className="p-5">
          <h2 id="responses-heading" className="text-base font-semibold">Correct vs incorrect</h2>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" style={{ color: CORRECT }} aria-hidden />
              <span className="font-semibold tabular-nums">{t.correct.toLocaleString("en-US")}</span> correct
            </span>
            <span className="inline-flex items-center gap-1.5">
              <XCircle className="h-4 w-4 text-warning-ink" aria-hidden />
              <span className="font-semibold tabular-nums">{t.incorrect.toLocaleString("en-US")}</span> incorrect
            </span>
            {t.accuracy !== null && <span className="text-muted">{t.accuracy}% accuracy overall</span>}
          </div>
          <div className="mt-3">
            <AccuracyBar correct={t.correct} incorrect={t.incorrect} />
          </div>
        </Card>
      </section>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card className="p-5">
          <h2 className="text-base font-semibold">Daily activity</h2>
          <p className="mb-4 text-sm text-muted">{pluralize(dailyCards, "card")} reviewed in the last 14 days</p>
          <ColumnChart title="Cards reviewed per day, last 14 days" series={SERIES} columns={a.daily.map((d) => ({ label: d.label, sublabel: d.sublabel, values: { correct: d.correct, incorrect: d.incorrect } }))} />
        </Card>
        <Card className="p-5">
          <h2 className="text-base font-semibold">Weekly activity</h2>
          <p className="mb-4 text-sm text-muted">{pluralize(weeklyCards, "card")} reviewed in the last 8 weeks</p>
          <ColumnChart title="Cards reviewed per week, last 8 weeks" series={SERIES} labelEvery={2} columns={a.weekly.map((d) => ({ label: d.label, sublabel: d.sublabel, values: { correct: d.correct, incorrect: d.incorrect } }))} />
        </Card>
      </div>

      {a.recommendations.length > 0 && (
        <section aria-labelledby="recs-heading">
          <h2 id="recs-heading" className="mb-3 flex items-center gap-2 text-lg font-semibold">
            <Lightbulb className="h-5 w-5 text-accent" aria-hidden /> Recommendations
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {a.recommendations.map((r) => (
              <li key={r.title}>
                <Card className="flex h-full flex-col p-4">
                  <p className="font-medium">{r.title}</p>
                  <p className="mt-1 flex-1 text-sm text-muted">{r.body}</p>
                  <Link href={r.href} className="touch mt-3 inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
                    {r.cta}
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card className="p-5">
          <h2 className="text-base font-semibold">Spaced repetition</h2>
          <p className="mb-4 text-sm text-muted">
            {a.srs.mastered} mastered (21+ day interval), {a.srs.learning} learning, {a.srs.struggling} missed twice or more
          </p>
          <ColumnChart
            title="Cards due for review, next 7 days"
            series={[{ key: "due", label: "Cards due", color: CORRECT }]}
            columns={a.srs.forecast.map((f) => ({ label: f.shortLabel, sublabel: f.sublabel, values: { due: f.count } }))}
            height={120}
          />
          <p className="mt-2 text-xs text-muted">Review forecast: cards due each day for the next week.</p>
        </Card>
        <Card className="p-5">
          <h2 className="text-base font-semibold">Confidence ratings</h2>
          <p className="mb-4 text-sm text-muted">{pluralize(ratingTotal, "card rating")} recorded</p>
          <ul className="space-y-2.5">
            {([1, 2, 3, 4] as Rating[]).map((r, i) => {
              const n = a.srs.ratings[i]!;
              return (
                <li key={r} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3 text-sm">
                  <span className="text-ink-soft">{RATING_LABELS[r]}</span>
                  <div className="h-2 rounded-full bg-sunken">
                    <div className="h-full rounded-full" style={{ width: `${ratingTotal ? (n / ratingTotal) * 100 : 0}%`, background: r >= 3 ? CORRECT : INCORRECT }} />
                  </div>
                  <span className="text-right tabular-nums">{n}</span>
                </li>
              );
            })}
          </ul>
          {a.modes.length > 0 && (
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mb-2 text-sm font-medium">By study mode</h3>
              <ul className="space-y-1 text-sm">
                {a.modes.map((m) => (
                  <li key={m.mode} className="flex justify-between gap-3">
                    <span className="text-ink-soft">{m.mode}</span>
                    <span className="text-muted tabular-nums">
                      {pluralize(m.sessions, "session")}, {m.accuracy === null ? "no score" : `${m.accuracy}%`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <ProgressTable title="Progress by deck" rows={a.decks} showLast />
        <ProgressTable title="Progress by subject" rows={a.subjects} />
      </div>
    </div>
  );
}

function ProgressTable({
  title,
  rows,
  showLast,
}: {
  title: string;
  rows: { key: string; title: string; href: string | null; sessions: number; correct: number; incorrect: number; accuracy: number | null; last: Date }[];
  showLast?: boolean;
}) {
  return (
    <Card className="p-5">
      <h2 className="mb-3 text-base font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No sessions yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">Name</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Sessions</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Cards</th>
                <th scope="col" className="w-28 py-2 font-medium">Accuracy</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 12).map((r) => (
                <tr key={r.key} className="border-b border-line last:border-0">
                  <td className="max-w-48 py-2.5 pr-3">
                    {r.href ? (
                      <Link href={r.href} className="touch-pad block truncate font-medium hover:text-accent">{r.title}</Link>
                    ) : (
                      <span className="block truncate text-muted">{r.title}</span>
                    )}
                    {showLast && <span className="text-xs text-muted">{timeAgo(r.last)}</span>}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{r.sessions}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{r.correct + r.incorrect}</td>
                  <td className="py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="w-9 text-right tabular-nums">{r.accuracy ?? "—"}%</span>
                      <div className="flex-1"><AccuracyBar correct={r.correct} incorrect={r.incorrect} /></div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
