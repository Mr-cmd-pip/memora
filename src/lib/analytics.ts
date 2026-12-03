import "server-only";
import { db } from "./db";
import { dueCount, studyableDeck } from "./review";
import { MODE_LABELS, parseMode } from "./srs";

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Consecutive days with at least one session, counting back from today (or yesterday). */
export function studyStreak(dates: Date[]) {
  const days = new Set(dates.map(dayKey));
  const cursor = new Date();
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Longest run of consecutive study days ever. */
export function longestStreak(dates: Date[]) {
  const days = [...new Set(dates.map((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()))].sort(
    (a, b) => a - b,
  );
  let best = 0;
  let run = 0;
  let prev = 0;
  for (const t of days) {
    const gap = Math.round((t - prev) / 86400000);
    run = prev && gap === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Monday-based week start. */
function startOfWeek(d: Date) {
  const s = startOfDay(d);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

type Bucket = { key: string; label: string; sublabel: string; sessions: number; correct: number; incorrect: number };

export async function getAnalytics(userId: string) {
  const now = new Date();
  const weeksBack = 8;
  const since = startOfWeek(now);
  since.setDate(since.getDate() - 7 * (weeksBack - 1));

  const [sessions, due, schedules, ratingGroups, ownCardCount] = await Promise.all([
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
        deck: { select: { id: true, title: true, subject: true, userId: true, visibility: true } },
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
  const dates = sessions.map((s) => s.completedAt);

  // Daily: last 14 days.
  const daily: Bucket[] = Array.from({ length: 14 }, (_, i) => {
    const d = startOfDay(now);
    d.setDate(d.getDate() - (13 - i));
    return {
      key: dayKey(d),
      label: d.toLocaleDateString("en", { weekday: "narrow" }),
      sublabel: d.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" }),
      sessions: 0,
      correct: 0,
      incorrect: 0,
    };
  });
  // Weekly: last 8 weeks (Monday start).
  const weekly: Bucket[] = Array.from({ length: weeksBack }, (_, i) => {
    const d = new Date(since);
    d.setDate(d.getDate() + 7 * i);
    return {
      key: dayKey(d),
      label: d.toLocaleDateString("en", { month: "short", day: "numeric" }),
      sublabel: `Week of ${d.toLocaleDateString("en", { month: "short", day: "numeric" })}`,
      sessions: 0,
      correct: 0,
      incorrect: 0,
    };
  });
  const byDay = new Map(daily.map((b) => [b.key, b]));
  const byWeek = new Map(weekly.map((b) => [b.key, b]));

  type Group = { key: string; title: string; href: string | null; sessions: number; correct: number; incorrect: number; last: Date };
  const decks = new Map<string, Group>();
  const subjects = new Map<string, Group>();
  const modes = new Map<string, { sessions: number; correct: number; incorrect: number }>();

  for (const s of sessions) {
    for (const b of [byDay.get(dayKey(s.completedAt)), byWeek.get(dayKey(startOfWeek(s.completedAt)))]) {
      if (!b) continue;
      b.sessions++;
      b.correct += s.knownCount;
      b.incorrect += s.practiceCount;
    }

    // Per deck. Sessions from deleted (or now-private) decks keep their own bucket.
    const visible = s.deck && (s.deck.userId === userId || s.deck.visibility === "PUBLIC");
    const deckKey = s.deckId && visible ? s.deckId : s.mode === "review" && !s.deckId ? "review" : "gone";
    const deckTitle =
      deckKey === "review" ? "Spaced review (mixed decks)" : deckKey === "gone" ? "Deleted or unavailable decks" : s.deck!.title;
    const href = visible ? (s.deck!.userId === userId ? `/decks/${s.deck!.id}` : `/d/${s.deck!.id}`) : deckKey === "review" ? "/review" : null;
    const subject = visible ? s.deck!.subject || "No subject" : deckKey === "review" ? "Mixed" : "Unknown";

    for (const [map, key, title, link] of [
      [decks, deckKey, deckTitle, href],
      [subjects, subject, subject, null],
    ] as const) {
      const g = map.get(key) ?? { key, title, href: link, sessions: 0, correct: 0, incorrect: 0, last: s.completedAt };
      g.sessions++;
      g.correct += s.knownCount;
      g.incorrect += s.practiceCount;
      g.last = s.completedAt;
      map.set(key, g);
    }

    const m = modes.get(s.mode) ?? { sessions: 0, correct: 0, incorrect: 0 };
    m.sessions++;
    m.correct += s.knownCount;
    m.incorrect += s.practiceCount;
    modes.set(s.mode, m);
  }

  // Spaced repetition state.
  const forecast = Array.from({ length: 7 }, (_, i) => {
    const d = startOfDay(now);
    d.setDate(d.getDate() + i);
    return {
      label: i === 0 ? "Today" : d.toLocaleDateString("en", { weekday: "short" }),
      sublabel: i === 0 ? "Due today (including overdue)" : d.toLocaleDateString("en", { weekday: "long", month: "short", day: "numeric" }),
      count: 0,
    };
  });
  const tomorrow = startOfDay(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  for (const s of schedules) {
    const idx = s.dueAt < tomorrow ? 0 : Math.round((startOfDay(s.dueAt).getTime() - startOfDay(now).getTime()) / 86400000);
    if (idx >= 0 && idx < 7) forecast[idx]!.count++;
  }
  const mastered = schedules.filter((s) => s.intervalDays >= 21).length;
  const learning = schedules.length - mastered;
  const struggling = schedules.filter((s) => s.lapses >= 2).length;
  const ratings = [1, 2, 3, 4].map((r) => ratingGroups.find((g) => g.rating === r)?._count._all ?? 0);

  const accuracyOf = (g: { correct: number; incorrect: number }) =>
    g.correct + g.incorrect ? Math.round((g.correct / (g.correct + g.incorrect)) * 100) : null;
  const deckList = [...decks.values()].sort((a, b) => b.last.getTime() - a.last.getTime());
  const subjectList = [...subjects.values()].sort((a, b) => b.correct + b.incorrect - (a.correct + a.incorrect));

  // Recommendations from performance.
  const recs: { title: string; body: string; href: string; cta: string }[] = [];
  if (due > 0) {
    recs.push({ title: `Review ${due} due card${due === 1 ? "" : "s"}`, body: "Reviewing on schedule is the most effective way to remember long-term.", href: "/review", cta: "Start review" });
  }
  const weak = deckList
    .filter((d) => d.href && d.href !== "/review" && d.correct + d.incorrect >= 5 && (accuracyOf(d) ?? 100) < 70)
    .sort((a, b) => (accuracyOf(a) ?? 0) - (accuracyOf(b) ?? 0))[0];
  if (weak) {
    recs.push({
      title: `Focus on “${weak.title}”`,
      body: `Your accuracy there is ${accuracyOf(weak)}%. Practice just the cards you've missed.`,
      href: `${weak.href}/study?mode=difficult`,
      cta: "Practice difficult cards",
    });
  }
  const streak = studyStreak(dates);
  const lastStudied = sessions.at(-1)?.completedAt;
  if (!lastStudied) {
    recs.push({ title: "Start your first session", body: "Study any deck to begin tracking your progress.", href: "/decks", cta: "My flashcards" });
  } else if (streak === 0) {
    recs.push({ title: "Restart your streak", body: "A short session today starts a new streak. Even five cards counts.", href: due ? "/review" : "/decks", cta: "Study now" });
  }
  const stale = deckList.find((d) => d.href?.startsWith("/decks/") && now.getTime() - d.last.getTime() > 14 * 86400000);
  if (stale) {
    recs.push({ title: `Revisit “${stale.title}”`, body: "You haven't studied it in over two weeks. A quick pass keeps it fresh.", href: `${stale.href}/study?mode=random`, cta: "Randomized review" });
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
    longest: longestStreak(dates),
    activeDays: new Set(dates.map(dayKey)).size,
    daily,
    weekly,
    decks: deckList.map((d) => ({ ...d, accuracy: accuracyOf(d) })),
    subjects: subjectList.map((s) => ({ ...s, accuracy: accuracyOf(s) })),
    modes: [...modes].map(([mode, m]) => ({ mode: MODE_LABELS[parseMode(mode)], ...m, accuracy: accuracyOf(m) })),
    srs: { due, tracked: schedules.length, mastered, learning, struggling, forecast, ratings },
    recommendations: recs.slice(0, 4),
  };
}
