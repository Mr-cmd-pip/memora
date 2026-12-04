import "server-only";
import { db } from "./db";
import { isShared } from "./community";
import { dueCount, studyableDeck } from "./review";
import { MODE_LABELS, parseMode } from "./srs";
import { dateKey, daysBetween, formatKey, shiftKey, weekdayIndex } from "./time";

/** Consecutive days with study activity, counting back from today (or from yesterday, so a streak isn't lost before you've studied today). */
export function studyStreak(dates: Date[], tz: string, now = new Date()) {
  const days = new Set(dates.map((d) => dateKey(d, tz)));
  let cursor = dateKey(now, tz);
  if (!days.has(cursor)) cursor = shiftKey(cursor, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak++;
    cursor = shiftKey(cursor, -1);
  }
  return streak;
}

/** Longest run of consecutive study days ever. */
export function longestStreak(dates: Date[], tz: string) {
  const days = [...new Set(dates.map((d) => dateKey(d, tz)))].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const key of days) {
    run = prev && daysBetween(prev, key) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = key;
  }
  return best;
}

/** Ratings count toward the streak for this many days back; older days come from finished sessions. */
const RECENT_RATING_DAYS = 8;

/**
 * Every moment that counts as studying: finished sessions (all time) plus card ratings from the last
 * few days (so rating cards without finishing a session still keeps today's streak). The dashboard and
 * analytics both use this, so their streaks always agree.
 */
export async function studyActivity(userId: string, now = new Date()) {
  const [sessions, ratings] = await Promise.all([
    db.studySession.findMany({ where: { userId }, select: { completedAt: true } }),
    db.reviewLog.findMany({
      where: { userId, reviewedAt: { gte: new Date(now.getTime() - RECENT_RATING_DAYS * 86400000) } },
      select: { reviewedAt: true },
    }),
  ]);
  return [...sessions.map((s) => s.completedAt), ...ratings.map((r) => r.reviewedAt)];
}

/** Monday of the week containing a day key. */
const weekStartKey = (key: string) => shiftKey(key, -weekdayIndex(key));

/** Scheduled cards due on each of the next 7 days; anything overdue counts as today. */
export function reviewForecast(dueDates: Date[], tz: string, now = new Date()) {
  const today = dateKey(now, tz);
  const forecast = Array.from({ length: 7 }, (_, i) => {
    const key = shiftKey(today, i);
    return {
      key,
      label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : formatKey(key, { weekday: "short" }),
      shortLabel: i === 0 ? "Today" : formatKey(key, { weekday: "short" }),
      sublabel: i === 0 ? "Due today (including overdue)" : formatKey(key, { weekday: "long", month: "short", day: "numeric" }),
      count: 0,
    };
  });
  for (const due of dueDates) {
    const idx = Math.max(0, daysBetween(today, dateKey(due, tz)));
    if (idx < 7) forecast[idx]!.count++;
  }
  return forecast;
}

/** A card counts as mastered once its review gap reaches three weeks, and as struggling after two lapses. */
export const MASTERED_DAYS = 21;
export const STRUGGLING_LAPSES = 2;
export function masteryOf(schedules: { intervalDays: number; lapses: number }[]) {
  const mastered = schedules.filter((s) => s.intervalDays >= MASTERED_DAYS).length;
  return {
    tracked: schedules.length,
    mastered,
    learning: schedules.length - mastered,
    struggling: schedules.filter((s) => s.lapses >= STRUGGLING_LAPSES).length,
  };
}

export const accuracyOf = (g: { correct: number; incorrect: number }) =>
  g.correct + g.incorrect ? Math.round((g.correct / (g.correct + g.incorrect)) * 100) : null;

type SessionRow = {
  completedAt: Date;
  knownCount: number;
  practiceCount: number;
  mode: string;
  deckId: string | null;
  deck: { id: string; title: string; subject: string; userId: string; visibility: string; removedAt: Date | null } | null;
};
export type DeckGroup = {
  key: string;
  title: string;
  href: string | null;
  subject: string;
  sessions: number;
  correct: number;
  incorrect: number;
  last: Date;
};

/** Where a session belongs: its deck (if still visible to you), mixed spaced review, or "gone". */
export function sessionDeck(s: SessionRow, userId: string) {
  const visible = !!s.deck && (s.deck.userId === userId || isShared(s.deck));
  const key = s.deckId && visible ? s.deckId : s.mode === "review" && !s.deckId ? "review" : "gone";
  const title = key === "review" ? "Spaced review (mixed decks)" : key === "gone" ? "Deleted or unavailable decks" : s.deck!.title;
  const href = visible ? (s.deck!.userId === userId ? `/decks/${s.deck!.id}` : `/d/${s.deck!.id}`) : key === "review" ? "/review" : null;
  const subject = visible ? s.deck!.subject || "No subject" : key === "review" ? "Mixed" : "Unknown";
  return { key, title, href, subject };
}

/** Per-deck totals from sessions (oldest first in, most recent first out). */
export function groupByDeck(sessions: SessionRow[], userId: string): DeckGroup[] {
  const decks = new Map<string, DeckGroup>();
  for (const s of sessions) {
    const d = sessionDeck(s, userId);
    const g = decks.get(d.key) ?? { ...d, sessions: 0, correct: 0, incorrect: 0, last: s.completedAt };
    g.sessions++;
    g.correct += s.knownCount;
    g.incorrect += s.practiceCount;
    if (s.completedAt > g.last) g.last = s.completedAt;
    decks.set(d.key, g);
  }
  return [...decks.values()].sort((a, b) => b.last.getTime() - a.last.getTime());
}

/** A deck you keep missing: at least 5 cards answered and under 70% right. Lowest first. */
export function weakestDeck(decks: DeckGroup[]) {
  return decks
    .filter((d) => d.href && d.href !== "/review" && d.correct + d.incorrect >= 5 && (accuracyOf(d) ?? 100) < 70)
    .sort((a, b) => (accuracyOf(a) ?? 0) - (accuracyOf(b) ?? 0))[0];
}

/** One of your own decks you haven't studied in over two weeks. */
export const STALE_DAYS = 14;
export function staleDeck(decks: DeckGroup[], now = new Date()) {
  return decks.find((d) => d.href?.startsWith("/decks/") && now.getTime() - d.last.getTime() > STALE_DAYS * 86400000);
}

type Bucket = { key: string; label: string; sublabel: string; sessions: number; correct: number; incorrect: number };

export async function getAnalytics(userId: string, tz: string) {
  const now = new Date();
  const weeksBack = 8;
  const today = dateKey(now, tz);
  const firstWeek = shiftKey(weekStartKey(today), -7 * (weeksBack - 1));

  const [sessions, due, schedules, ratingGroups, ownCardCount, activity] = await Promise.all([
    // Totals, streaks and progress come from study sessions (one source of truth with the dashboard).
    db.studySession.findMany({
      where: { userId },
      select: {
        completedAt: true,
        totalCards: true,
        knownCount: true,
        practiceCount: true,
        durationSec: true,
        mode: true,
        deckId: true,
        deckTitle: true,
        deck: { select: { id: true, title: true, subject: true, userId: true, visibility: true, removedAt: true } },
      },
      orderBy: { completedAt: "asc" },
    }),
    dueCount(userId),
    db.cardSchedule.findMany({
      where: { userId, card: { deck: studyableDeck(userId) } },
      select: { intervalDays: true, lapses: true, dueAt: true },
    }),
    db.reviewLog.groupBy({ by: ["rating"], where: { userId }, _count: { _all: true } }),
    db.card.count({ where: { deck: { userId } } }),
    studyActivity(userId, now),
  ]);

  const totals = sessions.reduce(
    (t, s) => ({
      sessions: t.sessions + 1,
      reviewed: t.reviewed + s.totalCards,
      correct: t.correct + s.knownCount,
      incorrect: t.incorrect + s.practiceCount,
      seconds: t.seconds + s.durationSec,
    }),
    { sessions: 0, reviewed: 0, correct: 0, incorrect: 0, seconds: 0 },
  );

  // Daily: last 14 days. Weekly: last 8 weeks (Monday start). Both in the user's time zone.
  const bucket = (key: string, label: string, sublabel: string): Bucket => ({ key, label, sublabel, sessions: 0, correct: 0, incorrect: 0 });
  const daily = Array.from({ length: 14 }, (_, i) => {
    const key = shiftKey(today, i - 13);
    return bucket(key, formatKey(key, { weekday: "narrow" }), formatKey(key, { weekday: "short", month: "short", day: "numeric" }));
  });
  const weekly = Array.from({ length: weeksBack }, (_, i) => {
    const key = shiftKey(firstWeek, 7 * i);
    const label = formatKey(key, { month: "short", day: "numeric" });
    return bucket(key, label, `Week of ${label}`);
  });
  const byDay = new Map(daily.map((b) => [b.key, b]));
  const byWeek = new Map(weekly.map((b) => [b.key, b]));

  type Group = { key: string; title: string; href: string | null; sessions: number; correct: number; incorrect: number; last: Date };
  const subjects = new Map<string, Group>();
  const modes = new Map<string, { sessions: number; correct: number; incorrect: number }>();

  for (const s of sessions) {
    const key = dateKey(s.completedAt, tz);
    for (const b of [byDay.get(key), byWeek.get(weekStartKey(key))]) {
      if (!b) continue;
      b.sessions++;
      b.correct += s.knownCount;
      b.incorrect += s.practiceCount;
    }

    const { subject } = sessionDeck(s, userId);
    const g = subjects.get(subject) ?? { key: subject, title: subject, href: null, sessions: 0, correct: 0, incorrect: 0, last: s.completedAt };
    g.sessions++;
    g.correct += s.knownCount;
    g.incorrect += s.practiceCount;
    g.last = s.completedAt;
    subjects.set(subject, g);

    const m = modes.get(s.mode) ?? { sessions: 0, correct: 0, incorrect: 0 };
    m.sessions++;
    m.correct += s.knownCount;
    m.incorrect += s.practiceCount;
    modes.set(s.mode, m);
  }

  const deckList = groupByDeck(sessions, userId);
  const subjectList = [...subjects.values()].sort((a, b) => b.correct + b.incorrect - (a.correct + a.incorrect));
  const mastery = masteryOf(schedules);
  const ratings = [1, 2, 3, 4].map((r) => ratingGroups.find((g) => g.rating === r)?._count._all ?? 0);

  // Recommendations from performance.
  const recs: { title: string; body: string; href: string; cta: string }[] = [];
  if (due > 0) {
    recs.push({ title: `Review ${due} due card${due === 1 ? "" : "s"}`, body: "Reviewing on schedule is the most effective way to remember long-term.", href: "/review", cta: "Start review" });
  }
  const weak = weakestDeck(deckList);
  if (weak) {
    recs.push({
      title: `Focus on “${weak.title}”`,
      body: `Your accuracy there is ${accuracyOf(weak)}%. Practice just the cards you've missed.`,
      href: `${weak.href}/study?mode=difficult`,
      cta: "Practice difficult cards",
    });
  }
  const streak = studyStreak(activity, tz, now);
  const lastStudied = sessions.at(-1)?.completedAt;
  if (!lastStudied) {
    recs.push({ title: "Start your first session", body: "Study any deck to begin tracking your progress.", href: "/decks", cta: "My flashcards" });
  } else if (streak === 0) {
    recs.push({ title: "Restart your streak", body: "A short session today starts a new streak. Even five cards counts.", href: due ? "/review" : "/decks", cta: "Study now" });
  }
  const stale = staleDeck(deckList, now);
  if (stale) {
    recs.push({ title: `Revisit “${stale.title}”`, body: "You haven't studied it in over two weeks. A quick pass keeps it fresh.", href: `${stale.href}/study?mode=random`, cta: "Study shuffled" });
  }
  const overall = accuracyOf(totals);
  if (overall !== null && overall >= 90 && totals.reviewed >= 30) {
    recs.push({ title: "Ready for a challenge", body: `You're at ${overall}% accuracy. Try Hard flashcards from your notes, or a community deck.`, href: "/ai", cta: "Generate hard cards" });
  }
  if (ownCardCount === 0) {
    recs.push({ title: "Create flashcards from your notes", body: "Let AI draft cards from a note or PDF; you review them before saving.", href: "/ai", cta: "Open AI Studio" });
  }

  return {
    totals: { ...totals, accuracy: accuracyOf(totals), minutes: Math.round(totals.seconds / 60) },
    streak,
    longest: longestStreak(activity, tz),
    activeDays: new Set(activity.map((d) => dateKey(d, tz))).size,
    daily,
    weekly,
    decks: deckList.map((d) => ({ ...d, accuracy: accuracyOf(d) })),
    subjects: subjectList.map((s) => ({ ...s, accuracy: accuracyOf(s) })),
    modes: [...modes].map(([mode, m]) => ({ mode: MODE_LABELS[parseMode(mode)], ...m, accuracy: accuracyOf(m) })),
    srs: { due, ...mastery, forecast: reviewForecast(schedules.map((s) => s.dueAt), tz, now), ratings },
    recommendations: recs.slice(0, 4),
  };
}
