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
  const tz = "UTC";
  const now = new Date("2026-06-15T15:00:00Z");
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000);
  it("counts back from today, or from yesterday if nothing today", () => {
    expect(studyStreak([daysAgo(0), daysAgo(1), daysAgo(2), daysAgo(4)], tz, now)).toBe(3);
    expect(studyStreak([daysAgo(1), daysAgo(2)], tz, now)).toBe(2);
    expect(studyStreak([daysAgo(2)], tz, now)).toBe(0);
    expect(studyStreak([], tz, now)).toBe(0);
  });
  it("finds the longest run, ignoring repeats on the same day", () => {
    expect(longestStreak([daysAgo(10), daysAgo(9), daysAgo(9), daysAgo(8), daysAgo(2), daysAgo(1)], tz)).toBe(3);
    expect(longestStreak([], tz)).toBe(0);
  });
  it("uses the user's calendar day, not the server's", () => {
    // 23:30 in Los Angeles on June 14 and 15 is already the next day in UTC.
    const la = "America/Los_Angeles";
    const evenings = [new Date("2026-06-14T06:30:00Z"), new Date("2026-06-15T06:30:00Z")];
    const laNow = new Date("2026-06-15T18:00:00Z"); // June 15, 11:00 in Los Angeles
    expect(studyStreak(evenings, la, laNow)).toBe(2);
    expect(studyStreak(evenings, "UTC", laNow)).toBe(2);
    // The same moment is June 13 in Los Angeles (two days ago: no streak) but June 14 in UTC (yesterday).
    const one = [new Date("2026-06-14T06:30:00Z")];
    expect(studyStreak(one, la, laNow)).toBe(0);
    expect(studyStreak(one, "UTC", laNow)).toBe(1);
  });
  it("is not confused by a daylight-saving change", () => {
    const ny = "America/New_York"; // clocks went forward on 2026-03-08
    const days = ["2026-03-07T15:00:00Z", "2026-03-08T15:00:00Z", "2026-03-09T15:00:00Z"].map((d) => new Date(d));
    expect(longestStreak(days, ny)).toBe(3);
    expect(studyStreak(days, ny, new Date("2026-03-09T20:00:00Z"))).toBe(3);
  });
});
