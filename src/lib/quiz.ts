/**
 * Quiz questions built from a deck's own cards. Pure: pass `rng` (Math.random by default) so the
 * server can build a quiz for the first render and the client can build a fresh one on "Try again".
 */
import type { QuizMode } from "./srs";

export type QuizCard = { id: string; question: string; answer: string };
export type Rng = () => number;

export type ChoiceQuestion = { kind: "choice"; cardId: string; prompt: string; options: string[]; correct: number };
export type TrueFalseQuestion = { kind: "truefalse"; cardId: string; prompt: string; shown: string; isTrue: boolean; answer: string };
export type WrittenQuestion = { kind: "written"; cardId: string; prompt: string; answer: string };
export type Question = ChoiceQuestion | TrueFalseQuestion | WrittenQuestion;
export type MatchRound = { pairs: QuizCard[] };

/** The fewest cards (with different answers) each quiz needs. */
export const QUIZ_MIN_CARDS: Record<QuizMode, number> = { choice: 2, truefalse: 2, match: 2, written: 1, exam: 2 };
export const MAX_CHOICES = 4;
export const MATCH_ROUND_SIZE = 6;
export const EXAM_LENGTH = 20;

export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Compare answers loosely: case, accents, punctuation, extra spaces and a leading "a/an/the" don't matter. */
export function normalizeAnswer(s: string) {
  return s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(the|an|a) /, "");
}

function distance(a: string, b: string) {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

export type Grade = "correct" | "close" | "incorrect";

/** Letters that may be wrong: none under 4 characters, 1 up to 7, then 1 more per 8 characters. */
export const typoAllowance = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : 1 + Math.floor(length / 8));

/**
 * Grade a typed answer. "close" means a small typo (see typoAllowance) and counts as correct. Answers that list alternatives ("a; b") accept either.
 */
export function gradeWritten(given: string, expected: string): Grade {
  const g = normalizeAnswer(given);
  if (!g) return "incorrect";
  const accepted = [expected, ...expected.split(/\s*[;\n]\s*/)].map(normalizeAnswer).filter(Boolean);
  if (accepted.includes(g)) return "correct";
  const digits = (x: string) => x.replace(/\D/g, "");
  for (const a of accepted) {
    // A different number is a different answer, never a typo ("1914" isn't "1918").
    if (digits(g) !== digits(a)) continue;
    if (distance(g, a) <= typoAllowance(a.length)) return "close";
  }
  return "incorrect";
}

/** Other cards' answers that read differently from this card's, for wrong options. */
function distractors(card: QuizCard, pool: readonly QuizCard[], rng: Rng) {
  const own = normalizeAnswer(card.answer);
  const seen = new Set([own]);
  const out: string[] = [];
  for (const c of shuffle(pool, rng)) {
    const n = normalizeAnswer(c.answer);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push(c.answer);
  }
  return out;
}

/** How many cards have different answers: quizzes with options need at least two. */
export function distinctAnswers(cards: readonly QuizCard[]) {
  return new Set(cards.map((c) => normalizeAnswer(c.answer)).filter(Boolean)).size;
}

export function choiceQuestion(card: QuizCard, pool: readonly QuizCard[], rng: Rng = Math.random): ChoiceQuestion {
  const wrong = distractors(card, pool, rng).slice(0, MAX_CHOICES - 1);
  const options = shuffle([card.answer, ...wrong], rng);
  return { kind: "choice", cardId: card.id, prompt: card.question, options, correct: options.indexOf(card.answer) };
}

export function trueFalseQuestion(card: QuizCard, pool: readonly QuizCard[], rng: Rng = Math.random): TrueFalseQuestion {
  const other = distractors(card, pool, rng)[0];
  const isTrue = other === undefined || rng() < 0.5;
  return { kind: "truefalse", cardId: card.id, prompt: card.question, shown: isTrue ? card.answer : other!, isTrue, answer: card.answer };
}

export function writtenQuestion(card: QuizCard): WrittenQuestion {
  return { kind: "written", cardId: card.id, prompt: card.question, answer: card.answer };
}

/** One question per card, in random order, for the multiple-choice, true/false or written quiz. */
export function buildQuiz(mode: "choice" | "truefalse" | "written", cards: readonly QuizCard[], rng: Rng = Math.random): Question[] {
  return shuffle(cards, rng).map((c) =>
    mode === "choice" ? choiceQuestion(c, cards, rng) : mode === "truefalse" ? trueFalseQuestion(c, cards, rng) : writtenQuestion(c),
  );
}

/**
 * A practice exam: up to EXAM_LENGTH cards, mixing multiple choice, true/false and written questions.
 * Long answers are never asked as written questions (nobody can type a paragraph word for word).
 */
export function buildExam(cards: readonly QuizCard[], rng: Rng = Math.random, length = EXAM_LENGTH): Question[] {
  const picked = shuffle(cards, rng).slice(0, length);
  const canChoose = distinctAnswers(cards) >= 2;
  return picked.map((c, i) => {
    const slot = i % 3;
    const typeable = normalizeAnswer(c.answer).length <= 40;
    if (slot === 2 && typeable) return writtenQuestion(c);
    if (slot === 1 && canChoose) return trueFalseQuestion(c, cards, rng);
    return canChoose ? choiceQuestion(c, cards, rng) : writtenQuestion(c);
  });
}

/**
 * Matching rounds of up to MATCH_ROUND_SIZE pairs. A last round of one pair would be no game,
 * so it joins the round before. Cards whose answers read the same share a round only once.
 */
export function buildMatchRounds(cards: readonly QuizCard[], rng: Rng = Math.random, size = MATCH_ROUND_SIZE): MatchRound[] {
  const rounds: QuizCard[][] = [];
  for (const c of shuffle(cards, rng)) {
    const n = normalizeAnswer(c.answer);
    let round = rounds.find((r) => r.length < size && !r.some((x) => normalizeAnswer(x.answer) === n));
    if (!round) rounds.push((round = []));
    round.push(c);
  }
  const last = rounds.at(-1);
  if (rounds.length > 1 && last && last.length === 1) {
    const lone = last[0]!;
    const home = rounds.slice(0, -1).find((r) => !r.some((x) => normalizeAnswer(x.answer) === normalizeAnswer(lone.answer)));
    if (home) {
      home.push(lone);
      rounds.pop();
    }
  }
  return rounds.filter((r) => r.length >= 2).map((pairs) => ({ pairs }));
}

/** Whether a quiz can run on these cards, and why not. */
export function quizAvailability(mode: QuizMode, cards: readonly QuizCard[]): { ok: true } | { ok: false; reason: string } {
  const need = QUIZ_MIN_CARDS[mode];
  if (cards.length < need) return { ok: false, reason: `Needs at least ${need} cards` };
  if (mode !== "written" && distinctAnswers(cards) < 2) return { ok: false, reason: "Needs cards with different answers" };
  return { ok: true };
}
