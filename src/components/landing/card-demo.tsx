"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { NEW_CARD, RATING_LABELS, formatInterval, nextSchedule, type Rating } from "@/lib/srs";
import { cn } from "@/lib/utils";

const CARDS = [
  { q: "What does the mitochondrion make for the cell?", a: "ATP, through aerobic respiration." },
  { q: "Capital of Australia?", a: "Canberra" },
  { q: "What is the derivative of sin x?", a: "cos x" },
];

/**
 * The home page's working flashcard: flip it, say how sure you were, and see when the
 * real scheduler (the same one the app uses) would bring it back.
 */
export function CardDemo() {
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [last, setLast] = useState<{ q: string; when: string } | null>(null);
  // Rating disables the buttons and swaps the card, so focus is moved on deliberately (never on first load).
  // Which element should take focus once it renders: set by an action, cleared when used.
  const moveFocus = useRef<"card" | "rating" | "again" | null>(null);
  const takeFocus = (target: "card" | "rating" | "again") => (el: HTMLElement | null) => {
    if (el && moveFocus.current === target) {
      moveFocus.current = null;
      el.focus({ preventScroll: true });
    }
  };
  // The rated card slides away (200ms) before the next arrives; clicks in between are ignored so rapid presses can't skip cards.
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  const done = i >= CARDS.length;
  const card = CARDS[i % CARDS.length]!;

  function rate(r: Rating) {
    if (leaving) return;
    const days = nextSchedule(NEW_CARD, r).intervalDays;
    setLast({ q: card.q, when: formatInterval(days) });
    moveFocus.current = i + 1 >= CARDS.length ? "again" : "card";
    const advance = () => {
      setLeaving(false);
      setFlipped(false);
      setI((n) => n + 1);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return advance();
    setLeaving(true);
    leaveTimer.current = setTimeout(advance, 200);
  }

  return (
    <div className="w-full max-w-md">
      <div className="relative">
        {/* The rest of the deck, squared up loosely behind the top card. */}
        <div className="absolute inset-0 translate-x-2 translate-y-2 rotate-2 rounded-xl border border-line-strong bg-surface shadow-sm" aria-hidden />
        <div className="absolute inset-0 -translate-x-1 translate-y-1 -rotate-1 rounded-xl border border-line-strong bg-surface" aria-hidden />

        {done ? (
          <div className="landing-swap relative flex h-64 flex-col items-center justify-center gap-4 rounded-xl border border-line-strong bg-surface p-8 text-center shadow-md">
            <p className="font-display text-xl font-semibold text-ink">That&apos;s the idea.</p>
            <p className="text-muted">Each card comes back just before you&apos;d forget it. Cards you know well come back less often.</p>
            <button
              ref={takeFocus("again")}
              type="button"
              onClick={() => {
                moveFocus.current = "card";
                setI(0);
                setLast(null);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-accent hover:bg-accent-soft"
            >
              <RotateCcw className="h-4 w-4" aria-hidden /> Try it again
            </button>
          </div>
        ) : (
          <div className="flip-scene relative">
            <div key={i} data-dir="next" className={cn("card-enter", leaving && "card-leave")}>
              <div
                ref={takeFocus("card")}
                role="button"
                tabIndex={0}
                data-flipped={flipped}
                onClick={() => setFlipped((f) => !f)}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    setFlipped((f) => !f);
                  }
                }}
                className="flip-card block h-64 w-full cursor-pointer rounded-xl text-left"
              >
                <div className="flip-face index-card flex flex-col overflow-hidden rounded-xl border border-line-strong shadow-md" aria-hidden={flipped}>
                  <div className="flex h-14 shrink-0 items-center justify-between px-6 text-sm">
                    <span className="font-semibold text-muted">Question</span>
                    <span className="text-muted tabular-nums">
                      {i + 1} of {CARDS.length}
                    </span>
                  </div>
                  <p className="flex-1 px-6 pt-1.5 font-display text-2xl leading-8 font-medium text-ink">{card.q}</p>
                  <span className="px-6 pb-3 text-right text-xs text-muted">Tap to flip</span>
                </div>
                <div
                  className="flip-face flip-back index-card-back flex flex-col items-center justify-center rounded-xl border border-line-strong p-6 text-center shadow-md"
                  aria-hidden={!flipped}
                >
                  <span className="mb-3 text-sm font-semibold text-accent">Answer</span>
                  <p className="font-display text-2xl leading-8 font-medium text-balance text-ink">{card.a}</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {!done && (
        <div className="mt-6 min-h-[4.75rem]">
          {flipped ? (
            <div key="rate" className="landing-swap">
              <p className="mb-2 text-sm font-medium text-ink-soft">How sure were you?</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="How sure were you?">
                {([1, 2, 3, 4] as Rating[]).map((r) => (
                  <button
                    key={r}
                    ref={r === 1 ? takeFocus("rating") : undefined}
                    type="button"
                    onClick={() => rate(r)}
                    disabled={leaving}
                    className={cn(
                      "min-h-11 rounded-lg border bg-surface px-2 text-sm font-medium transition-colors",
                      r <= 2
                        ? "border-warning-line text-warning-ink hover:bg-warning-soft"
                        : "border-success-line text-success-ink hover:bg-success-soft",
                    )}
                  >
                    {RATING_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div key="show" className="landing-swap">
              {/* Before the flip there is one thing to do, so one button, not four that can't be pressed yet. */}
              <p className="mb-2 text-sm font-medium text-ink-soft">Try to answer, then check.</p>
              <button
                type="button"
                onClick={() => {
                  moveFocus.current = "rating";
                  setFlipped(true);
                }}
                className="min-h-11 w-full rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-faint hover:bg-canvas"
              >
                Show answer
              </button>
            </div>
          )}
        </div>
      )}
      <p className="mt-3 min-h-5 text-sm text-muted" aria-live="polite">
        {last && (
          <span key={last.q} className="landing-swap inline-block">
            Scheduled: that card comes back in <strong className="font-semibold text-ink">{last.when}</strong>.
          </span>
        )}
      </p>
    </div>
  );
}
