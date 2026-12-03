/**
 * Spaced repetition: a small SM-2 variant with four confidence ratings.
 *
 *   1 Again  (didn't know it)      -> relearn in 10 minutes, ease drops, counts as a lapse
 *   2 Hard   (shaky, mostly wrong)  -> short interval, ease drops a little
 *   3 Good   (knew it)              -> interval grows by the ease factor
 *   4 Easy   (knew it instantly)    -> interval grows faster, ease rises
 *
 * Ratings 1-2 count as "Need practice" (incorrect); 3-4 as "Know it" (correct).
 */

export const RATINGS = [1, 2, 3, 4] as const;
export type Rating = (typeof RATINGS)[number];

export const RATING_LABELS: Record<Rating, string> = {
  1: "Not at all",
  2: "Shaky",
  3: "Fairly sure",
  4: "Confident",
};

export const isCorrect = (rating: Rating) => rating >= 3;

export type ScheduleState = {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
};

export const NEW_CARD: ScheduleState = { easeFactor: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 };

const MIN_EASE = 1.3;
const MAX_EASE = 3.0;
const MAX_INTERVAL_DAYS = 365;
const RELEARN_DAYS = 10 / (60 * 24); // 10 minutes
const DAY_MS = 24 * 60 * 60 * 1000;

const clampEase = (e: number) => Math.min(MAX_EASE, Math.max(MIN_EASE, Math.round(e * 100) / 100));

export function nextSchedule(prev: ScheduleState, rating: Rating, now = new Date()) {
  let { easeFactor, intervalDays, repetitions, lapses } = prev;

  switch (rating) {
    case 1:
      easeFactor = clampEase(easeFactor - 0.2);
      repetitions = 0;
      lapses += 1;
      intervalDays = RELEARN_DAYS;
      break;
    case 2:
      easeFactor = clampEase(easeFactor - 0.15);
      intervalDays = repetitions === 0 ? 0.5 : Math.max(1, intervalDays * 1.2);
      break;
    case 3:
      intervalDays = repetitions === 0 ? 1 : repetitions === 1 ? 3 : Math.max(intervalDays + 1, intervalDays * easeFactor);
      repetitions += 1;
      break;
    case 4:
      intervalDays = repetitions === 0 ? 4 : Math.max(intervalDays + 2, intervalDays * easeFactor * 1.3);
      easeFactor = clampEase(easeFactor + 0.15);
      repetitions += 1;
      break;
  }

  intervalDays = Math.min(MAX_INTERVAL_DAYS, intervalDays);
  return {
    easeFactor,
    intervalDays,
    repetitions,
    lapses,
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS),
  };
}

/**
 * How much a card needs attention: higher means review sooner.
 * Frequently missed cards (lapses), low ease and recent "Again/Hard" ratings rank first;
 * among similar cards the most overdue come first.
 */
export function difficultyScore(
  s: { easeFactor: number; lapses: number; lastRating: number | null; reviewCount: number; correctCount: number; dueAt: Date },
  now = new Date(),
) {
  const missRate = s.reviewCount ? 1 - s.correctCount / s.reviewCount : 0;
  const overdueDays = Math.max(0, (now.getTime() - s.dueAt.getTime()) / DAY_MS);
  return (
    s.lapses * 2 +
    (2.5 - s.easeFactor) * 4 +
    missRate * 3 +
    (s.lastRating !== null && s.lastRating <= 2 ? 2 : 0) +
    Math.min(overdueDays, 30) * 0.1
  );
}

/** A card counts as difficult once it has been missed or its ease has dropped. */
export function isDifficult(s: { easeFactor: number; lapses: number; lastRating: number | null }) {
  return s.lapses > 0 || s.easeFactor < 2.3 || (s.lastRating !== null && s.lastRating <= 2);
}

export function formatInterval(days: number) {
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 24 * 60))} min`;
  if (days < 1) return `${Math.round(days * 24)} h`;
  if (days < 30) return `${Math.round(days)} d`;
  if (days < 365) return `${Math.round(days / 30)} mo`;
  return `${Math.round(days / 365)} y`;
}

export const STUDY_MODES = ["flashcard", "random", "review", "difficult"] as const;
export type StudyMode = (typeof STUDY_MODES)[number];
export const MODE_LABELS: Record<StudyMode, string> = {
  flashcard: "Flashcard",
  random: "Randomized",
  review: "Review",
  difficult: "Difficult cards",
};
export const parseMode = (v: unknown): StudyMode =>
  STUDY_MODES.includes(v as StudyMode) ? (v as StudyMode) : "flashcard";

/** "in 10 min", "in 3 h", "on Dec 9" */
export function dueLabel(dueAt: Date, now = new Date()) {
  const days = (dueAt.getTime() - now.getTime()) / DAY_MS;
  if (days <= 0) return "now";
  if (days < 1) return `in ${formatInterval(days)}`;
  return `on ${dueAt.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" })}`;
}
