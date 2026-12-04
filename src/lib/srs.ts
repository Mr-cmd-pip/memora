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

/** The stored schedule, when there is one: lets nextSchedule tell an on-time review from an early one. */
export type ScheduleTiming = { dueAt?: Date | null; lastReviewedAt?: Date | null; lastRating?: number | null };

/** The interval an on-time review would give: the original SM-2 variant, unchanged. */
function onTime(prev: ScheduleState, rating: Rating) {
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
  return { easeFactor, intervalDays, repetitions, lapses };
}

/**
 * A card studied before it was due (in Flashcard or Shuffle mode, or a second pass in one sitting).
 * Without this, studying a deck three times in an afternoon would push its cards a week out.
 *
 * - Correct: the interval only grows by the share of the wait that actually passed, and ease is unchanged.
 * - Shaky: ease drops, but the interval doesn't grow.
 * - Missed: a lapse as usual, unless the card was already missed and is still waiting to be relearned,
 *   so practising a missed card again in the same sitting doesn't count against it twice.
 */
function early(prev: ScheduleState, rating: Rating, timing: Required<Pick<ScheduleTiming, "lastReviewedAt">> & ScheduleTiming, now: Date) {
  const lastRating = timing.lastRating ?? null;
  const alreadyMissed = lastRating !== null && lastRating <= 2;
  if (rating === 1) {
    if (lastRating === 1) return { ...prev, repetitions: 0, intervalDays: RELEARN_DAYS };
    return onTime(prev, 1);
  }
  if (rating === 2) {
    return { ...prev, easeFactor: alreadyMissed ? prev.easeFactor : clampEase(prev.easeFactor - 0.15) };
  }
  const elapsed = Math.max(0, (now.getTime() - timing.lastReviewedAt!.getTime()) / DAY_MS);
  const share = Math.min(1, elapsed / Math.max(prev.intervalDays, RELEARN_DAYS));
  const full = onTime(prev, rating);
  return {
    easeFactor: prev.easeFactor,
    intervalDays: prev.intervalDays + (full.intervalDays - prev.intervalDays) * share,
    repetitions: share >= 0.5 ? full.repetitions : prev.repetitions,
    lapses: prev.lapses,
  };
}

/**
 * The next schedule after a rating. Pass the stored schedule's dates (`timing`) so a card reviewed
 * before it was due isn't rescheduled as if the full wait had passed; on-time reviews are unaffected.
 */
export function nextSchedule(prev: ScheduleState, rating: Rating, now = new Date(), timing?: ScheduleTiming) {
  const isEarly = !!(timing?.dueAt && timing.lastReviewedAt && now.getTime() < timing.dueAt.getTime());
  const next = isEarly ? early(prev, rating, { ...timing, lastReviewedAt: timing!.lastReviewedAt! }, now) : onTime(prev, rating);
  const intervalDays = Math.min(MAX_INTERVAL_DAYS, next.intervalDays);
  return {
    easeFactor: next.easeFactor,
    intervalDays,
    repetitions: next.repetitions,
    lapses: next.lapses,
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS),
  };
}

/** How well a card is learned, from its review schedule. */
export const MASTERY_LEVELS = ["new", "learning", "familiar", "proficient", "mastered"] as const;
export type Mastery = (typeof MASTERY_LEVELS)[number];
export const MASTERY_LABELS: Record<Mastery, string> = {
  new: "New",
  learning: "Learning",
  familiar: "Familiar",
  proficient: "Proficient",
  mastered: "Mastered",
};
export const MASTERY_HINTS: Record<Mastery, string> = {
  new: "Not reviewed yet",
  learning: "Comes back within a day",
  familiar: "Remembered for a few days",
  proficient: "Remembered for a week or more",
  mastered: "Remembered for three weeks or more",
};
export type MasteryInput = { intervalDays: number; repetitions: number; reviewCount: number; lastRating: number | null };

export function masteryLevel(s: MasteryInput | null | undefined): Mastery {
  if (!s || s.reviewCount === 0) return "new";
  if (s.repetitions === 0 || s.intervalDays < 1 || (s.lastRating !== null && s.lastRating <= 1)) return "learning";
  if (s.intervalDays < 7) return "familiar";
  if (s.intervalDays < 21) return "proficient";
  return "mastered";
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

/** Flashcard modes rate each card and update its review schedule. */
export const FLASHCARD_MODES = ["flashcard", "random", "review", "difficult"] as const;
/** Quiz modes test recognition and recall; they record results (and misses) but never change the schedule. */
export const QUIZ_MODES = ["choice", "written", "truefalse", "match", "exam"] as const;
export const STUDY_MODES = [...FLASHCARD_MODES, ...QUIZ_MODES] as const;
export type FlashcardMode = (typeof FLASHCARD_MODES)[number];
export type QuizMode = (typeof QUIZ_MODES)[number];
export type StudyMode = (typeof STUDY_MODES)[number];
export const MODE_LABELS: Record<StudyMode, string> = {
  flashcard: "Flashcards",
  random: "Shuffle",
  review: "Spaced review",
  difficult: "Difficult cards",
  choice: "Multiple choice",
  written: "Written answer",
  truefalse: "True or false",
  match: "Matching",
  exam: "Practice exam",
};
export const isQuizMode = (m: StudyMode): m is QuizMode => (QUIZ_MODES as readonly string[]).includes(m);
export const parseMode = (v: unknown): StudyMode =>
  STUDY_MODES.includes(v as StudyMode) ? (v as StudyMode) : "flashcard";

/** "in 10 min", "in 3 h", "on Dec 9" */
export function dueLabel(dueAt: Date, now = new Date()) {
  const days = (dueAt.getTime() - now.getTime()) / DAY_MS;
  if (days <= 0) return "now";
  if (days < 1) return `in ${formatInterval(days)}`;
  return `on ${dueAt.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" })}`;
}
