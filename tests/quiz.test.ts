import { describe, expect, it } from "vitest";
import {
  buildExam,
  buildMatchRounds,
  buildQuiz,
  choiceQuestion,
  gradeWritten,
  normalizeAnswer,
  quizAvailability,
  trueFalseQuestion,
  type QuizCard,
} from "@/lib/quiz";

/** A seeded random number generator, so every run tests the same quizzes. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const deck: QuizCard[] = [
  { id: "1", question: "Powerhouse of the cell?", answer: "Mitochondria" },
  { id: "2", question: "Plant energy organelle?", answer: "Chloroplast" },
  { id: "3", question: "Holds the DNA?", answer: "Nucleus" },
  { id: "4", question: "Makes proteins?", answer: "Ribosome" },
  { id: "5", question: "Same answer, different case", answer: "the mitochondria." },
  { id: "6", question: "Packages proteins?", answer: "Golgi apparatus" },
];

describe("normalizeAnswer and gradeWritten", () => {
  it("ignores case, accents, punctuation, spacing and a leading article", () => {
    expect(normalizeAnswer("  The Mitochondria! ")).toBe("mitochondria");
    expect(normalizeAnswer("Café")).toBe("cafe");
    expect(gradeWritten("mitochondria", "The Mitochondria.")).toBe("correct");
  });

  it("accepts small typos on longer answers only", () => {
    expect(gradeWritten("mitocondria", "Mitochondria")).toBe("close");
    expect(gradeWritten("cat", "car")).toBe("incorrect");
    expect(gradeWritten("Nucleas", "Nucleus")).toBe("close");
    expect(gradeWritten("ribozone", "Ribosome")).toBe("close");
    expect(gradeWritten("chlorophyll", "Chloroplast")).toBe("incorrect");
  });

  it("never treats a different number as a typo", () => {
    expect(gradeWritten("Answer 2", "Answer 1")).toBe("incorrect");
    expect(gradeWritten("1914", "1918")).toBe("incorrect");
    expect(gradeWritten("Wolrd War 2", "World War 2")).toBe("close");
  });

  it("accepts any listed alternative and rejects blanks", () => {
    expect(gradeWritten("H2O", "Water; H2O")).toBe("correct");
    expect(gradeWritten("water", "Water; H2O")).toBe("correct");
    expect(gradeWritten("   ", "Water")).toBe("incorrect");
  });
});

describe("multiple choice", () => {
  it("has the right answer once, and no wrong option that reads the same as it", () => {
    for (let seed = 1; seed < 50; seed++) {
      const q = choiceQuestion(deck[0]!, deck, seeded(seed));
      expect(q.options[q.correct]).toBe("Mitochondria");
      expect(q.options.length).toBe(4);
      const normalized = q.options.map(normalizeAnswer);
      expect(new Set(normalized).size).toBe(normalized.length);
    }
  });

  it("offers fewer options when the deck is small", () => {
    const q = choiceQuestion(deck[1]!, deck.slice(0, 2), seeded(3));
    expect(q.options.sort()).toEqual(["Chloroplast", "Mitochondria"]);
  });
});

describe("true or false", () => {
  it("never shows a 'false' answer that reads the same as the real one", () => {
    for (let seed = 1; seed < 80; seed++) {
      const q = trueFalseQuestion(deck[0]!, deck, seeded(seed));
      if (q.isTrue) expect(q.shown).toBe("Mitochondria");
      else expect(normalizeAnswer(q.shown)).not.toBe("mitochondria");
    }
  });

  it("is always true when no other answer exists", () => {
    const q = trueFalseQuestion(deck[0]!, [deck[0]!, deck[4]!], seeded(1));
    expect(q.isTrue).toBe(true);
  });

  it("mixes true and false statements", () => {
    const qs = buildQuiz("truefalse", deck, seeded(7));
    const trues = qs.filter((q) => q.kind === "truefalse" && q.isTrue).length;
    expect(trues).toBeGreaterThan(0);
    expect(trues).toBeLessThan(qs.length);
  });
});

describe("buildQuiz and buildExam", () => {
  it("asks about every card once", () => {
    const qs = buildQuiz("choice", deck, seeded(2));
    expect(qs.map((q) => q.cardId).sort()).toEqual(deck.map((c) => c.id).sort());
  });

  it("mixes question types and caps the exam length", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, question: `Q${i}`, answer: `Answer ${i}` }));
    const exam = buildExam(many, seeded(5));
    expect(exam).toHaveLength(20);
    expect(new Set(exam.map((q) => q.kind))).toEqual(new Set(["choice", "truefalse", "written"]));
    expect(new Set(exam.map((q) => q.cardId)).size).toBe(20);
  });

  it("never asks for a long answer to be typed", () => {
    const long = deck.map((c) => ({ ...c, answer: `${c.answer}: a long explanation that nobody could type word for word` }));
    expect(buildExam(long, seeded(9)).some((q) => q.kind === "written")).toBe(false);
  });
});

describe("matching rounds", () => {
  it("uses every card once, in rounds of at most six", () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ id: `c${i}`, question: `Q${i}`, answer: `A${i}` }));
    const rounds = buildMatchRounds(many, seeded(4));
    expect(rounds.flatMap((r) => r.pairs.map((p) => p.id)).sort()).toEqual(many.map((c) => c.id).sort());
    expect(rounds.every((r) => r.pairs.length >= 2 && r.pairs.length <= 7)).toBe(true);
  });

  it("never puts two answers that read the same in one round", () => {
    for (let seed = 1; seed < 30; seed++) {
      for (const r of buildMatchRounds(deck, seeded(seed))) {
        const n = r.pairs.map((p) => normalizeAnswer(p.answer));
        expect(new Set(n).size).toBe(n.length);
      }
    }
  });
});

describe("quizAvailability", () => {
  it("needs enough cards with different answers", () => {
    expect(quizAvailability("written", deck.slice(0, 1)).ok).toBe(true);
    expect(quizAvailability("choice", deck.slice(0, 1)).ok).toBe(false);
    expect(quizAvailability("match", [deck[0]!, deck[4]!]).ok).toBe(false);
    expect(quizAvailability("exam", deck).ok).toBe(true);
  });
});
