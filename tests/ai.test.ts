import { describe, expect, it } from "vitest";
import { cleanCards, checkSourceLength, MAX_SOURCE_CHARS } from "@/lib/ai";

describe("cleanCards", () => {
  it("drops duplicates, near-duplicates by case/punctuation, and self-answers", () => {
    const out = cleanCards([
      { question: "What is ATP?", answer: "The cell's energy currency." },
      { question: "what is atp", answer: "Same question again" },
      { question: "Mitochondria", answer: "mitochondria" },
      { question: "  ", answer: "x" },
      { question: "What does DNA stand for?", answer: "" },
      { question: "Define osmosis.", answer: "Diffusion of water across a membrane." },
    ]);
    expect(out.map((c) => c.question)).toEqual(["What is ATP?", "Define osmosis."]);
  });
  it("skips questions on the avoid list", () => {
    const out = cleanCards([{ question: "What is ATP?", answer: "Energy" }], ["WHAT IS ATP?"]);
    expect(out).toEqual([]);
  });
  it("trims and caps lengths", () => {
    const [c] = cleanCards([{ question: `  ${"q".repeat(1500)}  `, answer: "a".repeat(3000) }]);
    expect(c!.question.length).toBe(1000);
    expect(c!.answer.length).toBe(2000);
  });
});

describe("checkSourceLength", () => {
  it("rejects too-short and too-long sources", () => {
    expect(() => checkSourceLength("too short")).toThrow();
    expect(() => checkSourceLength("x".repeat(MAX_SOURCE_CHARS + 1))).toThrow();
    expect(() => checkSourceLength("word ".repeat(40))).not.toThrow();
  });
});
