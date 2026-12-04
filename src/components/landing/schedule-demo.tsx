"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { NEW_CARD, RATING_LABELS, formatInterval, nextSchedule, type Rating, type ScheduleState } from "@/lib/srs";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MAX_REVIEWS = 6;

const PRESETS: { label: string; ratings: Rating[] }[] = [
  { label: "Fairly sure each time", ratings: [3, 3, 3, 3, 3] },
  { label: "Confident each time", ratings: [4, 4, 4, 4] },
  { label: "Forgot it once", ratings: [3, 3, 1, 3, 3, 3] },
];

/**
 * Rate one card several times and watch the gap before it comes back. The numbers come from the
 * same scheduler the app uses (lib/srs.ts), not from an illustration.
 */
export function ScheduleDemo() {
  const [ratings, setRatings] = useState<Rating[]>(PRESETS[0]!.ratings);

  const steps = useMemo(
    () =>
      ratings.reduce<{ rating: Rating; days: number; state: ScheduleState }[]>((acc, r) => {
        const next = nextSchedule(acc.at(-1)?.state ?? NEW_CARD, r, new Date(0));
        return [...acc, { rating: r, days: next.intervalDays, state: next }];
      }, []),
    [ratings],
  );

  const longest = Math.max(...steps.map((s) => s.days), 1);
  const last = steps.at(-1);

  return (
    <div data-reveal className="rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm text-muted">Try:</span>
        {PRESETS.map((p) => (
          <Button
            key={p.label}
            size="sm"
            variant="secondary"
            aria-pressed={p.ratings.join() === ratings.join()}
            className="aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent"
            onClick={() => setRatings(p.ratings)}
          >
            {p.label}
          </Button>
        ))}
      </div>

      <ol className="mt-5 space-y-2" aria-label="Reviews of one card">
        {steps.map((s, i) => (
          <li key={i} className="grid grid-cols-[4.5rem_6.5rem_1fr] items-center gap-3 text-sm sm:grid-cols-[5rem_7rem_1fr_6rem]">
            <span className="text-muted">Review {i + 1}</span>
            <span className={cn("font-medium", s.rating >= 3 ? "text-success-ink" : "text-warning-ink")}>{RATING_LABELS[s.rating]}</span>
            <span className="h-2 rounded-full bg-sunken" aria-hidden>
              <span
                className={cn("block h-full rounded-full transition-[width] duration-300", s.rating >= 3 ? "bg-accent" : "bg-warning")}
                // Square-root scale, so a 2-month gap and a 10-minute one both stay visible.
                style={{ width: `${Math.max(3, Math.sqrt(s.days / longest) * 100)}%` }}
              />
            </span>
            <span className="col-start-3 text-xs whitespace-nowrap text-muted tabular-nums sm:col-start-auto sm:text-right sm:text-sm">
              next in <span className="font-medium text-ink">{formatInterval(s.days)}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {ratings.length < MAX_REVIEWS ? (
          <>
            <span className="mr-1 text-sm text-muted">Add a review:</span>
            {([1, 2, 3, 4] as Rating[]).map((r) => (
              <Button
                key={r}
                size="sm"
                variant="ghost"
                className={r >= 3 ? "text-success-ink" : "text-warning-ink"}
                onClick={() => setRatings((all) => [...all, r])}
              >
                {RATING_LABELS[r]}
              </Button>
            ))}
          </>
        ) : (
          <span className="text-sm text-muted">That&apos;s six reviews.</span>
        )}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setRatings([])} disabled={!ratings.length}>
          <RotateCcw className="h-4 w-4" aria-hidden /> Clear
        </Button>
      </div>
      <p className="mt-3 min-h-5 text-sm text-ink-soft" aria-live="polite">
        {last
          ? `After ${steps.length} ${steps.length === 1 ? "review" : "reviews"}, this card comes back in ${formatInterval(last.days)}.`
          : "Add a review to see when the card would come back."}
      </p>
    </div>
  );
}
