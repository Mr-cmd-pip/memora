import "server-only";
import { db } from "./db";
import { PUBLIC_DECK, SHARED_DECK, SHARED_NOTE, ownNote } from "./community";
import { studyableDeck } from "./review";
import {
  MASTERED_DAYS,
  STRUGGLING_LAPSES,
  accuracyOf,
  groupByDeck,
  longestStreak,
  masteryOf,
  reviewForecast,
  staleDeck,
  studyActivity,
  studyStreak,
  weakestDeck,
} from "./analytics";
import { dateKey, daysBetween, formatKey, shiftKey } from "./time";
import { DEFAULT_GOAL } from "./dashboard-limits";

/** Sessions older than this don't change anything the dashboard shows (streaks use studyActivity). */
const HISTORY_DAYS = 400;
const CONTINUE_LIMIT = 4;
const RECENT_LIMIT = 4;
const RECOMMEND_LIMIT = 4;

export type ContinueDeck = {
  id: string;
  title: string;
  subject: string;
  own: boolean;
  author: string | null;
  href: string;
  studyHref: string;
  due: number;
  fresh: number;
  cards: number;
  mastered: number;
  lastStudied: Date | null;
};

export type Recommendation = {
  key: string;
  kind: "practice" | "revisit" | "saved" | "shared" | "create";
  title: string;
  reason: string;
  href: string;
  cta: string;
};

/**
 * Everything on the dashboard, from the user's own records. Days are counted in `tz`.
 * Progress toward the daily goal and the weekly chart both count card ratings (ReviewLog), which
 * every study mode records; the streak counts any day with a rating or a finished session.
 */
export async function getDashboard(userId: string, tz: string) {
  const now = new Date();
  const today = dateKey(now, tz);
  // A little over 7 days, so the oldest local day of the week is fully covered in any time zone.
  const weekSince = new Date(now.getTime() - 8 * 86400000);
  const historySince = new Date(now.getTime() - HISTORY_DAYS * 86400000);

  const [profile, sessions, logs, schedules, ownDecks, newCards, noteCount, opens, savedDecks, activity] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { dailyGoal: true } }),
    db.studySession.findMany({
      where: { userId, completedAt: { gte: historySince } },
      select: {
        completedAt: true,
        knownCount: true,
        practiceCount: true,
        durationSec: true,
        mode: true,
        deckId: true,
        deck: { select: { id: true, title: true, subject: true, userId: true, visibility: true, removedAt: true } },
      },
      orderBy: { completedAt: "asc" },
    }),
    db.reviewLog.findMany({ where: { userId, reviewedAt: { gte: weekSince } }, select: { reviewedAt: true, correct: true } }),
    db.cardSchedule.findMany({
      where: { userId, card: { deck: studyableDeck(userId) } },
      select: {
        intervalDays: true,
        lapses: true,
        dueAt: true,
        card: { select: { deck: { select: { id: true, title: true, subject: true, userId: true, user: { select: { username: true } } } } } },
      },
    }),
    db.deck.findMany({
      where: { userId },
      select: { id: true, title: true, subject: true, lastStudiedAt: true, updatedAt: true, _count: { select: { cards: true } } },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
    // Cards in your own decks you've never rated.
    db.card.groupBy({ by: ["deckId"], where: { deck: { userId }, schedules: { none: { userId } } }, _count: { _all: true } }),
    db.note.count({ where: ownNote(userId) }),
    db.recentOpen.findMany({ where: { userId }, orderBy: { openedAt: "desc" }, take: 24, select: { kind: true, itemId: true, openedAt: true } }),
    db.deckSave.findMany({
      where: { userId, deck: { ...SHARED_DECK, userId: { not: userId } } },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { deck: { select: { id: true, title: true, subject: true, user: { select: { username: true } }, _count: { select: { cards: true } } } } },
    }),
    studyActivity(userId, now),
  ]);

  // ---- Today: due cards, the daily goal, the streak.
  const due = schedules.filter((s) => s.dueAt <= now);
  const goal = profile?.dailyGoal ?? DEFAULT_GOAL;
  const ratedToday = logs.filter((l) => dateKey(l.reviewedAt, tz) === today).length;
  const streak = studyStreak(activity, tz, now);
  const studiedToday = activity.some((d) => dateKey(d, tz) === today);
  const nextDue = schedules.filter((s) => s.dueAt > now).reduce<Date | null>((min, s) => (!min || s.dueAt < min ? s.dueAt : min), null);

  // ---- The last 7 days, in the user's days.
  const week = Array.from({ length: 7 }, (_, i) => {
    const key = shiftKey(today, i - 6);
    return { key, label: i === 6 ? "Today" : formatKey(key, { weekday: "short" }), full: formatKey(key, { weekday: "long", month: "short", day: "numeric" }), rated: 0, correct: 0 };
  });
  const weekByKey = new Map(week.map((d) => [d.key, d]));
  for (const l of logs) {
    const d = weekByKey.get(dateKey(l.reviewedAt, tz));
    if (!d) continue;
    d.rated++;
    if (l.correct) d.correct++;
  }
  const weekSeconds = sessions.filter((s) => weekByKey.has(dateKey(s.completedAt, tz))).reduce((n, s) => n + s.durationSec, 0);
  const weekRated = week.reduce((n, d) => n + d.rated, 0);
  const weekCorrect = week.reduce((n, d) => n + d.correct, 0);

  // ---- Mastery across every card you're learning, plus your own cards not started yet.
  const fresh = newCards.reduce((n, g) => n + g._count._all, 0);
  const mastery = { ...masteryOf(schedules), fresh, masteredDays: MASTERED_DAYS, strugglingLapses: STRUGGLING_LAPSES };

  // ---- Continue studying: decks with cards due, then your own decks with new cards. Due first, then most recent.
  const lastByDeck = new Map<string, Date>();
  for (const s of sessions) if (s.deckId) lastByDeck.set(s.deckId, s.completedAt);
  type DeckInfo = { id: string; title: string; subject: string; own: boolean; author: string | null };
  const info = new Map<string, DeckInfo>();
  const dueByDeck = new Map<string, number>();
  const masteredByDeck = new Map<string, number>();
  for (const s of schedules) {
    const d = s.card.deck;
    if (!info.has(d.id)) info.set(d.id, { id: d.id, title: d.title, subject: d.subject, own: d.userId === userId, author: d.userId === userId ? null : d.user.username });
    if (s.dueAt <= now) dueByDeck.set(d.id, (dueByDeck.get(d.id) ?? 0) + 1);
    if (s.intervalDays >= MASTERED_DAYS) masteredByDeck.set(d.id, (masteredByDeck.get(d.id) ?? 0) + 1);
  }
  const ownById = new Map(ownDecks.map((d) => [d.id, d]));
  for (const d of ownDecks) info.set(d.id, { id: d.id, title: d.title, subject: d.subject, own: true, author: null });
  const freshByDeck = new Map(newCards.map((g) => [g.deckId, g._count._all]));

  const candidates = [...info.values()].filter((d) => (dueByDeck.get(d.id) ?? 0) > 0 || (freshByDeck.get(d.id) ?? 0) > 0);
  const lastOf = (id: string) => lastByDeck.get(id) ?? ownById.get(id)?.lastStudiedAt ?? null;
  candidates.sort(
    (a, b) =>
      Number((dueByDeck.get(b.id) ?? 0) > 0) - Number((dueByDeck.get(a.id) ?? 0) > 0) ||
      (lastOf(b.id)?.getTime() ?? 0) - (lastOf(a.id)?.getTime() ?? 0) ||
      (dueByDeck.get(b.id) ?? 0) - (dueByDeck.get(a.id) ?? 0),
  );
  const picked = candidates.slice(0, CONTINUE_LIMIT);
  const shown = new Set(picked.map((d) => d.id));

  // ---- Recommended, part 1 (from what's already loaded).
  // The weak-deck suggestion is kept even when that deck is in "Continue": it suggests a different
  // mode (only the cards you keep missing). Everything else skips decks already on the page.
  const recs: Recommendation[] = [];
  const groups = groupByDeck(sessions, userId);
  const weak = weakestDeck(groups);
  if (weak?.href) {
    recs.push({
      key: `weak:${weak.key}`,
      kind: "practice",
      title: weak.title,
      reason: `You've got ${accuracyOf(weak)}% right here so far. Practise just the cards you've missed.`,
      href: `${weak.href}/study?mode=difficult`,
      cta: "Practise difficult cards",
    });
  }
  const stale = staleDeck(groups, now);
  if (stale?.href && stale.key !== weak?.key && !shown.has(stale.key)) {
    recs.push({
      key: `stale:${stale.key}`,
      kind: "revisit",
      title: stale.title,
      reason: `Last studied ${daysBetween(dateKey(stale.last, tz), today)} days ago.`,
      href: `${stale.href}/study?mode=random`,
      cta: "Quick shuffled pass",
    });
  }
  const studied = new Set(sessions.map((s) => s.deckId).filter(Boolean));
  for (const { deck } of savedDecks) {
    if (recs.length >= RECOMMEND_LIMIT) break;
    if (studied.has(deck.id) || shown.has(deck.id) || info.has(deck.id)) continue;
    recs.push({
      key: `saved:${deck.id}`,
      kind: "saved",
      title: deck.title,
      reason: `You saved this deck by @${deck.user.username} (${deck._count.cards} cards) and haven't studied it yet.`,
      href: `/d/${deck.id}`,
      cta: "Open deck",
    });
  }

  // ---- Second (and last) round of queries, all at once.
  const otherIds = picked.filter((d) => !d.own).map((d) => d.id);
  const subjects = [...new Set([...ownDecks.map((d) => d.subject), ...[...info.values()].map((d) => d.subject)].filter(Boolean))];
  const exclude = [...new Set([...info.keys(), ...studied, ...savedDecks.map((s) => s.deck.id)])].filter((x): x is string => !!x);
  const ownCards = ownDecks.reduce((n, d) => n + d._count.cards, 0);
  const openedNotes = opens.filter((o) => o.kind === "note");
  const openedDecks = opens.filter((o) => o.kind === "deck");
  const noteSelect = { id: true, title: true, subject: true, updatedAt: true, userId: true, isDraft: true, user: { select: { username: true } } } as const;
  const deckSelect = { id: true, title: true, subject: true, updatedAt: true, userId: true, user: { select: { username: true } }, _count: { select: { cards: true } } } as const;
  const [otherDecks, shared, noteRows, deckRows, latestNote] = await Promise.all([
    otherIds.length ? db.deck.findMany({ where: { id: { in: otherIds } }, select: { id: true, _count: { select: { cards: true } } } }) : [],
    // Public decks in subjects you study, most liked first. Only real, published decks.
    recs.length < RECOMMEND_LIMIT && subjects.length
      ? db.deck.findMany({
          where: { ...PUBLIC_DECK, userId: { not: userId }, subject: { in: subjects }, id: { notIn: exclude }, cards: { some: {} } },
          orderBy: [{ likes: { _count: "desc" } }, { publishedAt: "desc" }],
          take: RECOMMEND_LIMIT - recs.length,
          select: { id: true, title: true, subject: true, user: { select: { username: true } }, _count: { select: { cards: true } } },
        })
      : [],
    // Recently opened (falls back to recently edited notes and studied decks until there's history).
    openedNotes.length
      ? db.note.findMany({ where: { id: { in: openedNotes.map((o) => o.itemId) }, OR: [ownNote(userId), SHARED_NOTE] }, select: noteSelect })
      : db.note.findMany({ where: ownNote(userId), orderBy: { updatedAt: "desc" }, take: RECENT_LIMIT, select: noteSelect }),
    openedDecks.length
      ? db.deck.findMany({ where: { id: { in: openedDecks.map((o) => o.itemId) }, OR: [{ userId }, SHARED_DECK] }, select: deckSelect })
      : db.deck.findMany({ where: { userId }, orderBy: [{ lastStudiedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }], take: RECENT_LIMIT, select: deckSelect }),
    // Nothing of your own to study yet: suggest turning your latest note into cards.
    ownCards === 0 && noteCount > 0
      ? db.note.findFirst({ where: ownNote(userId), orderBy: { updatedAt: "desc" }, select: { id: true, title: true } })
      : null,
  ]);

  const otherCounts = new Map(otherDecks.map((d) => [d.id, d._count.cards]));
  const continueDecks: ContinueDeck[] = picked.map((d) => {
    const href = d.own ? `/decks/${d.id}` : `/d/${d.id}`;
    return {
      ...d,
      href,
      // Review mode takes the due cards first, then new ones.
      studyHref: `${href}/study?mode=review`,
      due: dueByDeck.get(d.id) ?? 0,
      fresh: freshByDeck.get(d.id) ?? 0,
      cards: d.own ? (ownById.get(d.id)?._count.cards ?? 0) : (otherCounts.get(d.id) ?? 0),
      mastered: masteredByDeck.get(d.id) ?? 0,
      lastStudied: lastOf(d.id),
    };
  });

  for (const d of shared) {
    recs.push({
      key: `shared:${d.id}`,
      kind: "shared",
      title: d.title,
      reason: `Shared by @${d.user.username} in ${d.subject}, a subject you study. ${d._count.cards} cards.`,
      href: `/d/${d.id}`,
      cta: "Open deck",
    });
  }
  if (latestNote && recs.length < RECOMMEND_LIMIT) {
    recs.push({
      key: `create:${latestNote.id}`,
      kind: "create",
      title: latestNote.title || "Untitled note",
      reason: "Your latest note has no flashcards yet. AI Studio can draft some for you to check.",
      href: `/ai/generate?source=note:${latestNote.id}`,
      cta: "Draft flashcards",
    });
  }

  const openedAt = new Map(opens.map((o) => [`${o.kind}:${o.itemId}`, o.openedAt]));
  const byOpen = <T extends { id: string }>(kind: string, rows: T[]) =>
    openedAt.size && rows.some((r) => openedAt.has(`${kind}:${r.id}`))
      ? [...rows].sort((a, b) => (openedAt.get(`${kind}:${b.id}`)?.getTime() ?? 0) - (openedAt.get(`${kind}:${a.id}`)?.getTime() ?? 0))
      : rows;
  const recentNotes = byOpen("note", noteRows)
    .slice(0, RECENT_LIMIT)
    .map((n) => ({
      id: n.id,
      title: n.title || "Untitled note",
      subject: n.subject,
      href: n.userId === userId ? `/notes/${n.id}` : `/n/${n.id}`,
      author: n.userId === userId ? null : n.user.username,
      draft: n.userId === userId && n.isDraft,
      at: openedAt.get(`note:${n.id}`) ?? n.updatedAt,
    }));
  const recentDecks = byOpen("deck", deckRows)
    .slice(0, RECENT_LIMIT)
    .map((d) => ({
      id: d.id,
      title: d.title,
      subject: d.subject,
      href: d.userId === userId ? `/decks/${d.id}` : `/d/${d.id}`,
      author: d.userId === userId ? null : d.user.username,
      cards: d._count.cards,
      at: openedAt.get(`deck:${d.id}`) ?? d.updatedAt,
    }));

  return {
    today: {
      key: today,
      due: due.length,
      dueDecks: new Set(due.map((s) => s.card.deck.id)).size,
      fresh,
      nextDue,
      goal,
      ratedToday,
      streak,
      studiedToday,
      longest: longestStreak(activity, tz),
    },
    week: { days: week, rated: weekRated, accuracy: accuracyOf({ correct: weekCorrect, incorrect: weekRated - weekCorrect }), minutes: Math.round(weekSeconds / 60), goalDays: week.filter((d) => d.rated >= goal).length },
    forecast: reviewForecast(schedules.map((s) => s.dueAt), tz, now),
    mastery,
    continueDecks,
    recommendations: recs.slice(0, RECOMMEND_LIMIT),
    recent: { notes: recentNotes, decks: recentDecks, fromOpens: { notes: openedNotes.length > 0, decks: openedDecks.length > 0 } },
    counts: { notes: noteCount, decks: ownDecks.length, ownCards, sessions: sessions.length },
  };
}

export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;
