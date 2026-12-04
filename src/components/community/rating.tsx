"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Star } from "lucide-react";
import { rateContent } from "@/actions/community";
import { useToast } from "@/components/ui/toast";
import { cn, pluralize } from "@/lib/utils";

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/** "★ 4.3 · 12 ratings", or "No ratings yet". Read-only. */
export function RatingSummary({ count, average, className }: { count: number; average: number; className?: string }) {
  if (!count) return <span className={cn("text-sm text-muted", className)}>No ratings yet</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm", className)}>
      <Star className="h-4 w-4 fill-warning text-warning-ink" aria-hidden />
      <span className="font-medium text-ink tabular-nums">{fmt(average)}</span>
      <span className="sr-only">out of 5,</span>
      <span className="text-muted">· {pluralize(count, "rating")}</span>
    </span>
  );
}

/**
 * The average, and for signed-in visitors who don't own the item, five radio buttons to rate it
 * (arrow keys move between stars, like any radio group). "Clear" removes your rating.
 */
export function RatingControl({
  kind,
  id,
  initialCount,
  initialAverage,
  initialRating,
  signedIn,
  canRate,
}: {
  kind: "note" | "deck";
  id: string;
  initialCount: number;
  initialAverage: number;
  initialRating: number;
  signedIn: boolean;
  /** False for the owner, and for items that aren't shared. */
  canRate: boolean;
}) {
  const toast = useToast();
  const pathname = usePathname();
  const name = useId();
  const [state, setState] = useState({ count: initialCount, average: initialAverage, rating: initialRating });
  const [hover, setHover] = useState(0);
  const [pending, start] = useTransition();

  function rate(value: number) {
    if (value === state.rating) return;
    const prev = state;
    setState({ ...state, rating: value });
    start(async () => {
      try {
        const res = await rateContent(kind, id, value);
        if (res.ok) setState({ count: res.data.count, average: res.data.average, rating: res.data.rating });
        else {
          setState(prev);
          toast.error(res.error);
        }
      } catch {
        setState(prev);
        toast.error("Couldn't save your rating. Try again.");
      }
    });
  }

  const shown = hover || state.rating;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <RatingSummary count={state.count} average={state.average} />
      {canRate && !signedIn && (
        <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="text-sm text-accent hover:underline">
          Log in to rate
        </Link>
      )}
      {canRate && signedIn && (
        <div className="flex items-center gap-2">
          <fieldset className={cn("flex items-center", pending && "opacity-70")} onMouseLeave={() => setHover(0)}>
            <legend className="sr-only">Your rating</legend>
            {[1, 2, 3, 4, 5].map((v) => (
              <label key={v} className="cursor-pointer p-0.5" onMouseEnter={() => setHover(v)}>
                <input
                  type="radio"
                  name={name}
                  value={v}
                  checked={state.rating === v}
                  onChange={() => rate(v)}
                  className="peer sr-only"
                />
                <Star
                  className={cn(
                    "h-5 w-5 rounded-sm transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent",
                    v <= shown ? "fill-warning text-warning-ink" : "text-line-strong",
                  )}
                  aria-hidden
                />
                <span className="sr-only">{pluralize(v, "star")}</span>
              </label>
            ))}
          </fieldset>
          <span className="text-xs text-muted" aria-live="polite">
            {state.rating ? "Your rating" : "Rate this"}
          </span>
          {state.rating > 0 && (
            <button type="button" onClick={() => rate(0)} disabled={pending} className="text-xs text-muted underline hover:text-ink">
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  );
}
