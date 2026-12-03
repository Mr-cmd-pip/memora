import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/utils";
import { longestStreak, studyStreak } from "@/lib/analytics";

describe("safeNext (open-redirect guard)", () => {
  it("allows same-site paths", () => {
    expect(safeNext("/decks/abc?mode=review")).toBe("/decks/abc?mode=review");
  });
  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "\\\\evil.com",
    "javascript:alert(1)",
    "",
    "decks",
  ])("rejects %j", (bad) => {
    expect(safeNext(bad)).toBe("/dashboard");
  });
  it("rejects non-strings", () => {
    expect(safeNext(null)).toBe("/dashboard");
    expect(safeNext(["/x"])).toBe("/dashboard");
  });
});

describe("streaks", () => {
  const daysAgo = (n: number) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - n);
    return d;
  };
  it("counts back from today, or from yesterday if nothing today", () => {
    expect(studyStreak([daysAgo(0), daysAgo(1), daysAgo(2), daysAgo(4)])).toBe(3);
    expect(studyStreak([daysAgo(1), daysAgo(2)])).toBe(2);
    expect(studyStreak([daysAgo(2)])).toBe(0);
    expect(studyStreak([])).toBe(0);
  });
  it("finds the longest run, ignoring repeats on the same day", () => {
    expect(longestStreak([daysAgo(10), daysAgo(9), daysAgo(9), daysAgo(8), daysAgo(2), daysAgo(1)])).toBe(3);
    expect(longestStreak([])).toBe(0);
  });
});
