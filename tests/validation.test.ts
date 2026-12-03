import { describe, expect, it } from "vitest";
import { deckSchema, loginSchema, noteSchema, registerSchema, studyResultSchema } from "@/lib/validation";

describe("registerSchema", () => {
  const ok = { name: "Ada", username: "Ada_L", email: "ADA@Example.com ", password: "correct horse battery" };
  it("normalises username and email", () => {
    const r = registerSchema.parse(ok);
    expect(r.username).toBe("ada_l");
    expect(r.email).toBe("ada@example.com");
  });
  it("rejects bad usernames and short passwords", () => {
    expect(registerSchema.safeParse({ ...ok, username: "a b" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...ok, username: "x" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...ok, password: "short" }).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("caps password length", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x".repeat(129) }).success).toBe(false);
  });
});

describe("noteSchema", () => {
  const base = { title: "T", description: "", subject: "", category: "", content: "", tags: [] };
  it("dedupes and lowercases tags", () => {
    expect(noteSchema.parse({ ...base, tags: ["Bio", "bio", " BIO "] }).tags).toEqual(["bio"]);
  });
  it("rejects tags with markup characters", () => {
    expect(noteSchema.safeParse({ ...base, tags: ["<script>"] }).success).toBe(false);
  });
  it("rejects oversized content", () => {
    expect(noteSchema.safeParse({ ...base, content: "x".repeat(200_001) }).success).toBe(false);
  });
});

describe("deckSchema", () => {
  const base = { title: "Deck", description: "", subject: "", category: "", tags: [] };
  it("requires question and answer on every card", () => {
    expect(deckSchema.safeParse({ ...base, cards: [{ question: " ", answer: "a" }] }).success).toBe(false);
  });
  it("caps decks at 500 cards", () => {
    const cards = Array.from({ length: 501 }, (_, i) => ({ question: `q${i}`, answer: "a" }));
    expect(deckSchema.safeParse({ ...base, cards }).success).toBe(false);
  });
});

describe("studyResultSchema", () => {
  it("defaults mode and allows a null deck for cross-deck review", () => {
    const r = studyResultSchema.parse({ deckId: null, durationSec: 10, results: [{ cardId: "c1", known: true }] });
    expect(r.mode).toBe("flashcard");
  });
  it("rejects unknown modes and empty results", () => {
    expect(studyResultSchema.safeParse({ deckId: "d", mode: "cheat", durationSec: 1, results: [{ cardId: "c", known: true }] }).success).toBe(false);
    expect(studyResultSchema.safeParse({ deckId: "d", durationSec: 1, results: [] }).success).toBe(false);
  });
});
