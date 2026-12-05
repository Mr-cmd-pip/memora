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

describe("password rules for new passwords", () => {
  const ok = { name: "Ada Lovelace", username: "ada_l", email: "ada@example.com", password: "correct horse battery" };
  const fails = (password: string, extra: Record<string, string> = {}) => !registerSchema.safeParse({ ...ok, ...extra, password }).success;
  it("accepts a long passphrase", () => expect(fails("correct horse battery")).toBe(false));
  it("turns away common passwords, with digits or symbols added", () => {
    for (const p of ["password", "Password123", "12345678", "qwertyuiop", "P@ssw0rd", "iloveyou2024", "aaaaaaaa", "abcdefgh"]) expect(fails(p), p).toBe(true);
  });
  it("turns away passwords built from the person's own details", () => {
    expect(fails("lovelace2024!")).toBe(true);
    expect(fails("my-ada_l-secret")).toBe(true);
  });
  it("won't take a password bcrypt would silently cut at 72 bytes", () => {
    expect(fails("a1b2c3d4e5".repeat(8))).toBe(true); // 80 bytes
    expect(fails("héllo wörld ".repeat(7))).toBe(true); // under 128 characters but over 72 bytes
  });
  it("doesn't lock out anyone who signs in with an existing password", () => {
    expect(loginSchema.safeParse({ email: "a@b.co", password: "password" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "x".repeat(100) }).success).toBe(true);
  });
});
