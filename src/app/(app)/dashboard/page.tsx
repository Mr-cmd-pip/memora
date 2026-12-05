import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ScanLine,
  ArrowRight,
  BookOpenText,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  Compass,
  Flame,
  History,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getDashboard, type Dashboard, type Recommendation } from "@/lib/dashboard";
import { userTimeZone } from "@/lib/user-time";
import { dateKey, daysBetween, greetingFor, hourIn } from "@/lib/time";
import { Badge, Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { CORRECT, ColumnChart, INCORRECT } from "@/components/charts/column-chart";
import { GoalControl } from "@/components/dashboard/goal-control";
import { cn, pluralize, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  const tz = await userTimeZone();
  const d = await getDashboard(user.id, tz);
  const now = new Date();
  const firstName = user.name.split(" ")[0];
  const isNew = d.counts.notes === 0 && d.counts.decks === 0 && d.counts.sessions === 0 && d.mastery.tracked === 0;

  return (
    <div className="space-y-8">
      {/* Welcome, with the one-line answer to "what now?" and quick-create actions. */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl leading-tight font-semibold sm:text-3xl">
            {greetingFor(hourIn(now, tz))}, {firstName}
          </h1>
          <p className="mt-1.5 max-w-2xl text-ink-soft">{summaryLine(d, tz, now, isNew)}</p>
        </div>
        <nav aria-label="Create" className="flex flex-wrap gap-2 lg:shrink-0">
          <ButtonLink href="/notes/new" variant="secondary" size="sm">
            <Plus className="h-4 w-4" aria-hidden /> New note
          </ButtonLink>
          <ButtonLink href="/scan" variant="secondary" size="sm">
            <ScanLine className="h-4 w-4" aria-hidden /> Scan notes
          </ButtonLink>
          <ButtonLink href="/decks/new" variant="secondary" size="sm">
            <Plus className="h-4 w-4" aria-hidden /> New deck
          </ButtonLink>
          <ButtonLink href="/ai" variant="secondary" size="sm">
            <Sparkles className="h-4 w-4" aria-hidden /> Generate with AI
          </ButtonLink>
        </nav>
      </header>

      <TodayPanel d={d} tz={tz} now={now} />

      {isNew ? (
        <GettingStarted />
      ) : (
        <>
          <ContinueStudying d={d} />

          {/* Progress at a glance: three panels of equal weight, below the thing to do. */}
          <div className="grid gap-8 lg:grid-cols-2 xl:grid-cols-3">
            <UpcomingReviews d={d} />
            <WeeklyActivity d={d} />
            <Mastery d={d} />
          </div>

          {d.recommendations.length > 0 && <Recommended items={d.recommendations} />}

          <RecentlyOpened d={d} />
        </>
      )}
    </div>
  );
}

function summaryLine(d: Dashboard, tz: string, now: Date, isNew: boolean) {
  const t = d.today;
  const left = Math.max(0, t.goal - t.ratedToday);
  if (isNew) return "Welcome to Card.io. Start with a note or a deck, and this page will fill in as you study.";
  if (t.due > 0) {
    return `${pluralize(t.due, "card")} due for review${left > 0 ? `, and ${left} more to reach today's goal` : ". You've already reached today's goal"}.`;
  }
  if (t.fresh > 0) return `You're caught up on reviews. ${pluralize(t.fresh, "new card")} ${t.fresh === 1 ? "is" : "are"} ready to learn.`;
  if (t.nextDue) return `You're all caught up. The next card is due ${whenDue(t.nextDue, tz, now)}.`;
  return "You're all caught up. Add cards to a deck to keep learning.";
}

/** "later today at 4:30 PM", "tomorrow", "on Friday", "on Dec 18". */
function whenDue(at: Date, tz: string, now: Date) {
  const days = daysBetween(dateKey(now, tz), dateKey(at, tz));
  if (days <= 0) return `later today at ${at.toLocaleTimeString("en", { timeZone: tz, hour: "numeric", minute: "2-digit" })}`;
  if (days === 1) return "tomorrow";
  if (days < 7) return `on ${at.toLocaleDateString("en", { timeZone: tz, weekday: "long" })}`;
  return `on ${at.toLocaleDateString("en", { timeZone: tz, month: "short", day: "numeric" })}`;
}

function SectionTitle({ id, icon, children, action }: { id: string; icon: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id={id} className="flex items-center gap-2 text-lg font-semibold">
        <span className="text-muted [&>svg]:h-4 [&>svg]:w-4" aria-hidden>
          {icon}
        </span>
        {children}
      </h2>
      {action}
    </div>
  );
}

const linkClass = "touch text-sm font-medium text-accent hover:underline";

/* ---------------------------------------------------------------- Today */

function TodayPanel({ d, tz, now }: { d: Dashboard; tz: string; now: Date }) {
  const t = d.today;
  const done = t.ratedToday >= t.goal;
  const pct = Math.min(100, Math.round((t.ratedToday / t.goal) * 100));
  return (
    <section aria-labelledby="today-heading">
      <h2 id="today-heading" className="sr-only">
        Today
      </h2>
      <Card className="grid divide-y divide-line md:grid-cols-[1.7fr_1fr_1fr] md:divide-x md:divide-y-0">
        {/* Due now: the main thing to do. */}
        <div className="flex flex-col rounded-t-xl bg-accent-soft/40 p-5 max-md:rounded-b-none sm:p-6 md:rounded-l-xl md:rounded-tr-none">
          <p className="text-sm font-medium text-ink-soft">Due for review</p>
          {t.due > 0 ? (
            <>
              <p className="mt-1 font-display text-4xl font-semibold tabular-nums">
                {t.due.toLocaleString("en-US")} <span className="text-lg font-medium text-ink-soft">{t.due === 1 ? "card" : "cards"}</span>
              </p>
              <p className="mt-1 text-sm text-muted">
                From {pluralize(t.dueDecks, "deck")}. The ones you&apos;re most likely to forget come first.
              </p>
              <div className="mt-auto pt-4">
                <ButtonLink href="/review/session" size="lg">Start review</ButtonLink>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 flex items-center gap-2 font-display text-2xl font-semibold">
                <CheckCircle2 className="h-6 w-6 text-success" aria-hidden /> All caught up
              </p>
              <p className="mt-1 text-sm text-muted">
                {t.nextDue ? `Next card due ${whenDue(t.nextDue, tz, now)}.` : "Nothing is scheduled yet."}
                {t.fresh > 0 && ` ${pluralize(t.fresh, "new card")} ready to learn.`}
              </p>
              {t.fresh > 0 && (
                <div className="mt-auto pt-4">
                  <ButtonLink href="/review/session" size="lg">Learn new cards</ButtonLink>
                </div>
              )}
            </>
          )}
        </div>

        {/* Daily goal. */}
        <div className="flex flex-col p-5 sm:p-6">
          <p id="goal-label" className="text-sm font-medium text-muted">
            Daily goal
          </p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {t.ratedToday.toLocaleString("en-US")}
            <span className="text-lg font-medium text-ink-soft"> / {t.goal} cards</span>
          </p>
          <progress
            className={cn("meter mt-3", done && "is-done")}
            max={t.goal}
            value={Math.min(t.ratedToday, t.goal)}
            aria-labelledby="goal-label"
            aria-valuetext={`${t.ratedToday} of ${t.goal} cards rated today`}
          />
          <p className="mt-2 text-sm text-muted">
            {done ? "Goal reached for today." : `${t.goal - t.ratedToday} to go · ${pct}%`}
          </p>
          <div className="mt-auto -ml-2.5 pt-2">
            <GoalControl goal={t.goal} />
          </div>
        </div>

        {/* Streak. */}
        <div className="flex flex-col p-5 sm:p-6">
          <p className="text-sm font-medium text-muted">Study streak</p>
          <p className="mt-1 flex items-center gap-2 font-display text-2xl font-semibold tabular-nums">
            <Flame className={cn("h-6 w-6", t.streak > 0 ? "text-warning" : "text-faint")} aria-hidden />
            {t.streak} <span className="text-lg font-medium text-ink-soft">{t.streak === 1 ? "day" : "days"}</span>
          </p>
          <p className="mt-1 text-sm text-muted">
            {t.studiedToday
              ? "You've studied today."
              : t.streak > 0
                ? "Study today to keep it going."
                : "Study today to start a streak."}
          </p>
          {t.longest > 0 && <p className="mt-auto pt-3 text-sm text-muted">Longest: {pluralize(t.longest, "day")}</p>}
        </div>
      </Card>
    </section>
  );
}

/* ---------------------------------------------------------------- Continue studying */

function ContinueStudying({ d }: { d: Dashboard }) {
  return (
    <section aria-labelledby="continue-heading">
      <SectionTitle id="continue-heading" icon={<Layers />} action={<Link href="/decks" className={linkClass}>All decks</Link>}>
        Continue studying
      </SectionTitle>
      {d.continueDecks.length === 0 ? (
        <Card className="p-5 text-sm text-ink-soft">
          {d.counts.decks === 0 ? (
            <>
              No decks yet. <Link href="/decks/new" className={linkClass}>Create a deck</Link> or{" "}
              <Link href="/ai" className={linkClass}>generate cards from a note</Link>.
            </>
          ) : (
            "No deck has cards due or new cards waiting. Add cards to a deck, or study one from start to finish."
          )}
        </Card>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
          {d.continueDecks.map((deck) => {
            const masteredPct = deck.cards ? Math.round((deck.mastered / deck.cards) * 100) : 0;
            return (
              <li key={deck.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <Link href={deck.href} className="touch-pad inline-block font-semibold hover:text-accent">
                    <span className="line-clamp-1">{deck.title}</span>
                  </Link>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    {deck.subject && <Badge tone="accent">{deck.subject}</Badge>}
                    {deck.author && <span>by @{deck.author}</span>}
                    <span>{deck.lastStudied ? `Studied ${timeAgo(deck.lastStudied)}` : "Not studied yet"}</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    {deck.due > 0 && (
                      <span className="font-medium text-ink">
                        <mark className="rounded-sm bg-highlight px-1 text-on-highlight">{deck.due} due</mark>
                      </span>
                    )}
                    {deck.fresh > 0 && <span className="text-ink-soft">{deck.fresh} new</span>}
                    {deck.cards > 0 && (
                      <span className="text-muted">
                        {deck.mastered}/{deck.cards} mastered ({masteredPct}%)
                      </span>
                    )}
                  </div>
                </div>
                <ButtonLink href={deck.studyHref} size="sm" variant="secondary" className="self-start sm:self-center">
                  {deck.due > 0 ? "Review" : "Learn"} <ArrowRight className="h-4 w-4" aria-hidden />
                </ButtonLink>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- Upcoming reviews */

function UpcomingReviews({ d }: { d: Dashboard }) {
  const total = d.forecast.reduce((n, f) => n + f.count, 0);
  const peak = Math.max(...d.forecast.map((f) => f.count), 1);
  return (
    <section aria-labelledby="upcoming-heading" className="flex flex-col">
      <SectionTitle id="upcoming-heading" icon={<CalendarClock />}>
        Upcoming reviews
      </SectionTitle>
      <Card className="flex-1 p-5">
        {d.mastery.tracked === 0 ? (
          <p className="text-sm text-ink-soft">Cards get a review date after you rate them for the first time.</p>
        ) : (
          <>
            <p className="text-sm text-muted">{pluralize(total, "card")} due in the next 7 days</p>
            <ol className="mt-3 space-y-1.5" aria-label="Cards due per day">
              {d.forecast.map((f, i) => (
                <li key={f.key} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                  <span className={i === 0 ? "font-medium text-ink" : "text-ink-soft"}>{f.label}</span>
                  <span className="h-2 rounded-full bg-sunken" aria-hidden>
                    {f.count > 0 && (
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(4, (f.count / peak) * 100)}%` }} />
                    )}
                  </span>
                  <span className="text-right font-medium tabular-nums">{f.count}</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </Card>
    </section>
  );
}

/* ---------------------------------------------------------------- Weekly activity */

function WeeklyActivity({ d }: { d: Dashboard }) {
  const w = d.week;
  return (
    <section aria-labelledby="week-heading" className="flex flex-col">
      <SectionTitle id="week-heading" icon={<History />} action={<Link href="/analytics" className={linkClass}>Analytics</Link>}>
        This week
      </SectionTitle>
      <Card className="flex-1 p-5">
        <dl className="mb-4 grid grid-cols-3 gap-3 text-sm">
          <WeekStat label="Cards rated" value={w.rated.toLocaleString("en-US")} />
          <WeekStat label="Right first time" value={w.accuracy === null ? "None yet" : `${w.accuracy}%`} />
          <WeekStat label="Goal met" value={`${w.goalDays} of 7 days`} />
        </dl>
        <ColumnChart
          title="Cards rated per day, last 7 days"
          height={120}
          series={[
            { key: "correct", label: "Knew it", color: CORRECT },
            { key: "incorrect", label: "Needed practice", color: INCORRECT },
          ]}
          columns={w.days.map((day) => ({
            label: day.label,
            sublabel: day.full,
            values: { correct: day.correct, incorrect: day.rated - day.correct },
          }))}
        />
        {w.minutes > 0 && <p className="mt-3 text-xs text-muted">{pluralize(w.minutes, "minute")} in finished sessions this week.</p>}
      </Card>
    </section>
  );
}

function WeekStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/* ---------------------------------------------------------------- Mastery */

function Mastery({ d }: { d: Dashboard }) {
  const m = d.mastery;
  const total = m.tracked + m.fresh;
  const parts = [
    { key: "mastered", label: "Mastered", value: m.mastered, className: "bg-success", hint: `Next review ${m.masteredDays}+ days away` },
    { key: "learning", label: "Learning", value: m.learning, className: "bg-accent", hint: "Seen, still on short gaps" },
    { key: "new", label: "New", value: m.fresh, className: "bg-line-strong", hint: "In your decks, not rated yet" },
  ];
  return (
    <section aria-labelledby="mastery-heading" className="flex flex-col">
      <SectionTitle id="mastery-heading" icon={<Target />}>
        Flashcard mastery
      </SectionTitle>
      <Card className="flex-1 p-5">
        {total === 0 ? (
          <p className="text-sm text-ink-soft">Add cards to a deck and study them to see your progress here.</p>
        ) : (
          <>
            <p className="text-sm text-muted">
              <span className="font-display text-2xl font-semibold text-ink tabular-nums">{Math.round((m.mastered / total) * 100)}%</span>{" "}
              of {pluralize(total, "card")} mastered
            </p>
            <div className="mt-3 flex h-3 gap-[2px] overflow-hidden rounded-full" aria-hidden>
              {parts.map((p) =>
                p.value > 0 ? <span key={p.key} className={p.className} style={{ flexGrow: p.value, flexBasis: 0 }} /> : null,
              )}
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              {parts.map((p) => (
                <div key={p.key} className="flex items-center gap-2.5">
                  <span className={cn("h-2.5 w-2.5 shrink-0 rounded-sm", p.className)} aria-hidden />
                  <dt className="font-medium text-ink">{p.label}</dt>
                  <dd className="contents">
                    <span className="text-muted">{p.hint}</span>
                    <span className="ml-auto font-medium tabular-nums">{p.value.toLocaleString("en-US")}</span>
                  </dd>
                </div>
              ))}
            </dl>
            {m.struggling > 0 && (
              <p className="mt-4 border-t border-line pt-3 text-sm text-ink-soft">
                {pluralize(m.struggling, "card")} forgotten {m.strugglingLapses} or more times. Open a deck and choose{" "}
                <span className="font-medium text-ink">Difficult cards</span> to practise just those.
              </p>
            )}
          </>
        )}
      </Card>
    </section>
  );
}

/* ---------------------------------------------------------------- Recommended */

const REC_ICON: Record<Recommendation["kind"], ReactNode> = {
  practice: <RotateCcw />,
  revisit: <History />,
  saved: <Bookmark />,
  shared: <Compass />,
  create: <Sparkles />,
};

function Recommended({ items }: { items: Recommendation[] }) {
  return (
    <section aria-labelledby="recommended-heading">
      <SectionTitle id="recommended-heading" icon={<Compass />}>
        Recommended for you
      </SectionTitle>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((r) => (
          <li key={r.key}>
            <Card className="flex h-full gap-3 p-4">
              <span className="mt-0.5 text-accent [&>svg]:h-4 [&>svg]:w-4" aria-hidden>
                {REC_ICON[r.kind]}
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <p className="line-clamp-1 font-semibold">{r.title}</p>
                <p className="mt-1 text-sm text-ink-soft">{r.reason}</p>
                <Link href={r.href} className={cn(linkClass, "mt-auto inline-flex items-center gap-1 self-start pt-2")}>
                  {r.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------------------------------------------------------- Recently opened */

function RecentlyOpened({ d }: { d: Dashboard }) {
  const r = d.recent;
  return (
    <section aria-labelledby="recent-heading">
      <h2 id="recent-heading" className="sr-only">
        Recent notes and decks
      </h2>
      <div className="grid gap-8 lg:grid-cols-2">
        <RecentList
          title={r.fromOpens.notes ? "Recently opened notes" : "Recently edited notes"}
          icon={<BookOpenText />}
          allHref="/notes"
          allLabel="All notes"
          empty={
            <>
              No notes yet. <Link href="/notes/new" className={linkClass}>Write one</Link>.
            </>
          }
          items={r.notes.map((n) => ({
            id: n.id,
            href: n.href,
            title: n.title,
            meta: [n.subject, n.author && `by @${n.author}`, n.draft && "Draft", timeAgo(n.at)],
          }))}
        />
        <RecentList
          title={r.fromOpens.decks ? "Recently opened decks" : "Recent decks"}
          icon={<Layers />}
          allHref="/decks"
          allLabel="All decks"
          empty={
            <>
              No decks yet. <Link href="/decks/new" className={linkClass}>Create one</Link>.
            </>
          }
          items={r.decks.map((x) => ({
            id: x.id,
            href: x.href,
            title: x.title,
            meta: [x.subject, x.author && `by @${x.author}`, pluralize(x.cards, "card"), timeAgo(x.at)],
          }))}
        />
      </div>
    </section>
  );
}

function RecentList({
  title,
  icon,
  allHref,
  allLabel,
  empty,
  items,
}: {
  title: string;
  icon: ReactNode;
  allHref: string;
  allLabel: string;
  empty: ReactNode;
  items: { id: string; href: string; title: string; meta: (string | false | null | undefined)[] }[];
}) {
  const id = `recent-${allHref.slice(1)}`;
  return (
    <div role="group" aria-labelledby={id}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 id={id} className="flex items-center gap-2 font-semibold">
          <span className="text-muted [&>svg]:h-4 [&>svg]:w-4" aria-hidden>
            {icon}
          </span>
          {title}
        </h3>
        <Link href={allHref} className={linkClass}>
          {allLabel}
        </Link>
      </div>
      {items.length === 0 ? (
        <Card className="p-5 text-sm text-ink-soft">{empty}</Card>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
          {items.map((it) => (
            <li key={it.id}>
              <Link href={it.href} className="block px-4 py-3 transition-colors hover:bg-canvas">
                <span className="line-clamp-1 font-medium text-ink">{it.title}</span>
                <span className="mt-0.5 block text-xs text-muted">{it.meta.filter(Boolean).join(" · ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- First visit */

function GettingStarted() {
  const steps = [
    { icon: <BookOpenText />, title: "Write a note", body: "Keep what you're learning in Markdown, by subject.", href: "/notes/new", cta: "New note" },
    { icon: <Sparkles />, title: "Make flashcards", body: "Write cards yourself, or let AI Studio draft them from a note or PDF.", href: "/decks/new", cta: "New deck" },
    { icon: <Compass />, title: "Or start from a shared deck", body: "Study a deck someone has published, or copy it to edit.", href: "/explore", cta: "Browse Explore" },
  ];
  return (
    <section aria-labelledby="start-heading">
      <SectionTitle id="start-heading" icon={<Plus />}>
        Get started
      </SectionTitle>
      <ol className="grid gap-3 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Card className="flex h-full flex-col p-5">
              <span className="flex items-center gap-2 text-sm text-muted">
                <span className="font-display font-semibold tabular-nums">{i + 1}</span>
                <span className="text-accent [&>svg]:h-4 [&>svg]:w-4" aria-hidden>
                  {s.icon}
                </span>
              </span>
              <p className="mt-2 font-semibold">{s.title}</p>
              <p className="mt-1 text-sm text-ink-soft">{s.body}</p>
              <Link href={s.href} className={cn(linkClass, "mt-auto inline-flex items-center gap-1 self-start pt-3")}>
                {s.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </Card>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted">
        Your streak, weekly activity and progress appear here once you&apos;ve studied a few cards.
      </p>
    </section>
  );
}
