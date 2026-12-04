import { describe, expect, it } from "vitest";
import { NEW_CARD, masteryLevel, nextSchedule, type Rating, type ScheduleState } from "@/lib/srs";

const DAY = 86_400_000;
const t0 = new Date("2026-12-04T09:00:00Z");
const at = (ms: number) => new Date(t0.getTime() + ms);

/** Rate a card the way the server does: passing the stored schedule's dates along. */
function rate(stored: (ScheduleState & { dueAt: Date; lastReviewedAt: Date; lastRating: number }) | null, rating: Rating, now: Date) {
  const next = nextSchedule(stored ?? NEW_CARD, rating, now, stored ?? undefined);
  return { ...next, lastReviewedAt: now, lastRating: rating };
}

describe("on-time reviews are unchanged", () => {
  it("gives the same result with or without the stored dates once the card is due", () => {
    let s = rate(null, 3, t0); // 1 day
    s = rate(s, 3, at(1 * DAY)); // due exactly now: 3 days
    const withTiming = rate(s, 3, at(4 * DAY + 60_000));
    const without = nextSchedule(s, 3, at(4 * DAY + 60_000));
    expect(withTiming.intervalDays).toBe(without.intervalDays);
    expect(withTiming.easeFactor).toBe(without.easeFactor);
    expect(withTiming.intervalDays).toBeCloseTo(7.5);
  });

  it("follows 1 → 3 → 7.5 days when every review happens on its due date", () => {
    let s = rate(null, 3, t0);
    expect(s.intervalDays).toBe(1);
    s = rate(s, 3, s.dueAt);
    expect(s.intervalDays).toBe(3);
    s = rate(s, 3, s.dueAt);
    expect(s.intervalDays).toBeCloseTo(7.5);
  });
});

describe("early reviews (studying ahead)", () => {
  it("doesn't push a card out a week when a deck is studied three times in one afternoon", () => {
    let s = rate(null, 3, t0);
    s = rate(s, 3, at(30 * 60_000));
    s = rate(s, 3, at(60 * 60_000));
    // Before the fix this was 7.5 days.
    expect(s.intervalDays).toBeLessThan(1.2);
    expect(s.dueAt.getTime() - at(60 * 60_000).getTime()).toBeLessThan(1.2 * DAY);
  });

  it("grows the interval in proportion to how much of the wait passed", () => {
    const s = rate(null, 3, t0); // interval 1 day, due at t0 + 1d
    const half = rate(s, 3, at(DAY / 2));
    // Halfway through a 1-day wait: halfway from 1 day towards the on-time 3 days.
    expect(half.intervalDays).toBeCloseTo(2);
    expect(half.easeFactor).toBe(s.easeFactor);
  });

  it("doesn't raise ease for an early 'Confident'", () => {
    const s = rate(null, 3, t0);
    const e = rate(s, 4, at(60_000));
    expect(e.easeFactor).toBe(2.5);
  });

  it("doesn't grow the interval for an early 'Shaky', but lowers ease", () => {
    let s = rate(null, 3, t0);
    s = rate(s, 3, s.dueAt); // 3 days
    const shaky = rate(s, 2, at(DAY + 60_000));
    expect(shaky.intervalDays).toBe(3);
    expect(shaky.easeFactor).toBeCloseTo(2.35);
  });

  it("still counts a lapse when a known card is missed early", () => {
    const s = rate(null, 3, t0);
    const missed = rate(s, 1, at(60_000));
    expect(missed.lapses).toBe(1);
    expect(missed.intervalDays * 24 * 60).toBeCloseTo(10);
  });

  it("counts a miss once when the card is practised again before it's relearned", () => {
    const first = rate(null, 1, t0);
    expect(first.lapses).toBe(1);
    expect(first.easeFactor).toBeCloseTo(2.3);
    // "Practice missed" a minute later, missed again.
    const again = rate(first, 1, at(60_000));
    expect(again.lapses).toBe(1);
    expect(again.easeFactor).toBeCloseTo(2.3);
    // And a shaky answer while relearning doesn't lower ease a second time.
    const shaky = rate(first, 2, at(60_000));
    expect(shaky.easeFactor).toBeCloseTo(2.3);
  });

  it("counts a second miss once the relearning wait has passed", () => {
    const first = rate(null, 1, t0);
    const later = rate(first, 1, at(11 * 60_000));
    expect(later.lapses).toBe(2);
    expect(later.easeFactor).toBeCloseTo(2.1);
  });

  it("lets a relearned card graduate once enough of the wait has passed", () => {
    const missed = rate(null, 1, t0);
    const recovered = rate(missed, 3, at(9 * 60_000));
    expect(recovered.repetitions).toBe(1);
    expect(recovered.intervalDays).toBeGreaterThan(0.8);
  });
});

describe("masteryLevel", () => {
  const base = { intervalDays: 0, repetitions: 0, reviewCount: 0, lastRating: null };
  it("grades cards from new to mastered", () => {
    expect(masteryLevel(null)).toBe("new");
    expect(masteryLevel(base)).toBe("new");
    expect(masteryLevel({ ...base, reviewCount: 1, lastRating: 1, intervalDays: 0.007 })).toBe("learning");
    expect(masteryLevel({ ...base, reviewCount: 1, repetitions: 1, intervalDays: 1, lastRating: 3 })).toBe("familiar");
    expect(masteryLevel({ ...base, reviewCount: 3, repetitions: 3, intervalDays: 7.5, lastRating: 3 })).toBe("proficient");
    expect(masteryLevel({ ...base, reviewCount: 5, repetitions: 5, intervalDays: 30, lastRating: 4 })).toBe("mastered");
  });

  it("drops a missed card back to learning", () => {
    expect(masteryLevel({ intervalDays: 30, repetitions: 0, reviewCount: 6, lastRating: 1 })).toBe("learning");
  });
});
