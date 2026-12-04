import { describe, expect, it } from "vitest";
import { dateKey, daysBetween, greetingFor, hourIn, parseTimeZone, shiftKey, weekdayIndex } from "@/lib/time";

describe("time zone helpers", () => {
  it("rejects bad time zones", () => {
    expect(parseTimeZone("Europe/Paris")).toBe("Europe/Paris");
    expect(parseTimeZone("Not/AZone")).toBeNull();
    expect(parseTimeZone("")).toBeNull();
    expect(parseTimeZone(undefined)).toBeNull();
  });
  it("gives the local calendar day and hour", () => {
    const t = new Date("2026-01-01T03:00:00Z");
    expect(dateKey(t, "UTC")).toBe("2026-01-01");
    expect(dateKey(t, "America/Chicago")).toBe("2025-12-31");
    expect(hourIn(t, "America/Chicago")).toBe(21);
    expect(hourIn(new Date("2026-01-01T00:30:00Z"), "UTC")).toBe(0);
  });
  it("does day arithmetic on keys", () => {
    expect(shiftKey("2026-02-28", 1)).toBe("2026-03-01");
    expect(shiftKey("2026-01-01", -1)).toBe("2025-12-31");
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(weekdayIndex("2026-12-07")).toBe(0); // a Monday
    expect(weekdayIndex("2026-12-06")).toBe(6); // a Sunday
  });
  it("greets by hour", () => {
    expect(greetingFor(8)).toBe("Good morning");
    expect(greetingFor(14)).toBe("Good afternoon");
    expect(greetingFor(21)).toBe("Good evening");
    expect(greetingFor(2)).toBe("Good evening");
  });
});
