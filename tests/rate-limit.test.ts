import { describe, expect, it } from "vitest";
import { rateLimit, resetRateLimit, retryMessage } from "@/lib/rate-limit";

describe("rateLimit", () => {
  it("allows up to the limit within the window, then blocks", () => {
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) expect(rateLimit("t:a", 3, 60_000, t + i).ok).toBe(true);
    const blocked = rateLimit("t:a", 3, 60_000, t + 10);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfterSec).toBe(60);
  });
  it("slides: old hits expire", () => {
    const t = 2_000_000;
    rateLimit("t:b", 1, 1000, t);
    expect(rateLimit("t:b", 1, 1000, t + 500).ok).toBe(false);
    expect(rateLimit("t:b", 1, 1000, t + 1001).ok).toBe(true);
  });
  it("keys are independent and can be reset", () => {
    const t = 3_000_000;
    rateLimit("t:c", 1, 60_000, t);
    expect(rateLimit("t:d", 1, 60_000, t).ok).toBe(true);
    expect(rateLimit("t:c", 1, 60_000, t).ok).toBe(false);
    resetRateLimit("t:c");
    expect(rateLimit("t:c", 1, 60_000, t).ok).toBe(true);
  });
  it("formats retry messages", () => {
    expect(retryMessage({ retryAfterSec: 30 })).toBe("Too many attempts. Please try again in 30 seconds.");
    expect(retryMessage({ retryAfterSec: 61 }, "Slow down")).toBe("Slow down. Please try again in 2 minutes.");
  });
});
