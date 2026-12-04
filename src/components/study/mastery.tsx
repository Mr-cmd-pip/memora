import { MASTERY_HINTS, MASTERY_LABELS, MASTERY_LEVELS, type Mastery } from "@/lib/srs";
import { cn } from "@/lib/utils";

const BADGE: Record<Mastery, string> = {
  new: "bg-sunken text-ink-soft",
  learning: "bg-warning-soft text-warning-ink",
  familiar: "bg-accent-soft text-accent",
  proficient: "bg-accent-soft text-accent",
  mastered: "bg-success-soft text-success-ink",
};

const FILL: Record<Mastery, string> = {
  new: "bg-line-strong",
  learning: "bg-warning",
  familiar: "bg-accent/45",
  proficient: "bg-accent",
  mastered: "bg-success",
};

/** Filled dots (0–4) so the level reads without relying on colour. */
function Pips({ level }: { level: Mastery }) {
  const n = MASTERY_LEVELS.indexOf(level);
  return (
    <span className="inline-flex gap-0.5" aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={cn("h-1.5 w-1.5 rounded-full", i <= n ? "bg-current" : "bg-current/20")} />
      ))}
    </span>
  );
}

/** A card's mastery level, e.g. "Familiar". */
export function MasteryBadge({ level, className }: { level: Mastery; className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium", BADGE[level], className)}
      title={MASTERY_HINTS[level]}
    >
      <Pips level={level} />
      <span>
        <span className="sr-only">Mastery: </span>
        {MASTERY_LABELS[level]}
      </span>
    </span>
  );
}

/** How many cards are at each mastery level: a stacked bar with a labelled legend. */
export function MasteryBar({ counts, className }: { counts: Record<Mastery, number>; className?: string }) {
  const total = MASTERY_LEVELS.reduce((n, m) => n + counts[m], 0);
  return (
    <div className={className}>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-line" aria-hidden>
        {total > 0 &&
          MASTERY_LEVELS.map((m) =>
            counts[m] ? <div key={m} className={FILL[m]} style={{ width: `${(counts[m] / total) * 100}%` }} /> : null,
          )}
      </div>
      <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {MASTERY_LEVELS.map((m) => (
          <div key={m} className="flex items-center gap-1.5" title={MASTERY_HINTS[m]}>
            <span className={cn("h-2 w-2 rounded-full", FILL[m])} aria-hidden />
            <dt className="text-muted">{MASTERY_LABELS[m]}</dt>
            <dd className="font-semibold tabular-nums text-ink">{counts[m]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
