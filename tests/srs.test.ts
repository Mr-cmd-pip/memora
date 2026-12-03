import { describe, expect, it } from "vitest";
import { NEW_CARD, dueLabel, isCorrect, nextSchedule, parseMode } from "@/lib/srs";

const now = new Date("2026-12-03T12:00:00Z");
const DAY = 86_400_000;

describe("nextSchedule", () => {
  it("schedules a missed card 10 minutes out and records a lapse", () => {
    const s = nextSchedule(NEW_CARD, 1, now);
    expect(s.lapses).toBe(1);
    expect(s.repetitions).toBe(0);
    expect(s.dueAt.getTime() - now.getTime()).toBe(10 * 60_000);
    expect(s.easeFactor).toBeCloseTo(2.3);
  });

  it("grows intervals 1 → 3 → ×ease for 'Fairly sure'", () => {
    let s = { ...NEW_CARD };
    const intervals: number[] = [];
    for (let i = 0; i < 4; i++) {
      s = nextSchedule(s, 3, now);
      intervals.push(s.intervalDays);
    }
    expect(intervals[0]).toBe(1);
    expect(intervals[1]).toBe(3);
    expect(intervals[2]).toBeCloseTo(7.5);
    expect(intervals[3]).toBeGreaterThan(intervals[2]!);
  });

  it("gives 'Confident' a longer first interval and raises ease", () => {
    const s = nextSchedule(NEW_CARD, 4, now);
    expect(s.intervalDays).toBe(4);
    expect(s.easeFactor).toBeCloseTo(2.65);
    expect(s.dueAt.getTime() - now.getTime()).toBe(4 * DAY);
  });

  it("clamps ease to [1.3, 3.0] and caps the interval at a year", () => {
    let s = { ...NEW_CARD };
    for (let i = 0; i < 20; i++) s = nextSchedule(s, 1, now);
    expect(s.easeFactor).toBe(1.3);
    s = { ...NEW_CARD };
    for (let i = 0; i < 30; i++) s = nextSchedule(s, 4, now);
    expect(s.easeFactor).toBe(3);
    expect(s.intervalDays).toBe(365);
  });

  it("treats ratings 3 and 4 as correct", () => {
    expect([1, 2, 3, 4].map((r) => isCorrect(r as 1 | 2 | 3 | 4))).toEqual([false, false, true, true]);
  });
});

describe("helpers", () => {
  it("parses unknown study modes as flashcard", () => {
    expect(parseMode("review")).toBe("review");
    expect(parseMode("nope")).toBe("flashcard");
    expect(parseMode(undefined)).toBe("flashcard");
  });

  it("labels due times", () => {
    expect(dueLabel(new Date(now.getTime() - 1000), now)).toBe("now");
    expect(dueLabel(new Date(now.getTime() + 10 * 60_000), now)).toBe("in 10 min");
    expect(dueLabel(new Date(now.getTime() + 3 * DAY), now)).toMatch(/^on /);
  });
});
