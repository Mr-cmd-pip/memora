import Link from "next/link";
import { Brain, Flame, Layers, Shuffle } from "lucide-react";
import { MODE_LABELS, STUDY_MODES, type StudyMode } from "@/lib/srs";
import { cn } from "@/lib/utils";

const ICONS = { flashcard: Layers, random: Shuffle, review: Brain, difficult: Flame } as const;
export const MODE_HINTS: Record<StudyMode, string> = {
  flashcard: "Every card, in deck order",
  random: "Every card, shuffled",
  review: "Cards due by spaced repetition",
  difficult: "Cards you've missed or found hard",
};

/** Links to study a deck in each mode. */
export function StudyModeTabs({
  base,
  mode,
  counts,
}: {
  base: string;
  mode?: StudyMode;
  counts?: Partial<Record<StudyMode, number>>;
}) {
  return (
    <nav aria-label="Study modes" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STUDY_MODES.map((m) => {
        const Icon = ICONS[m];
        const n = counts?.[m];
        return (
          <Link
            key={m}
            href={m === "flashcard" ? base : `${base}?mode=${m}`}
            aria-current={mode === m ? "page" : undefined}
            className={cn(
              "rounded-xl border px-3 py-2.5 text-sm transition-colors",
              mode === m ? "border-accent bg-accent-soft/60 text-accent" : "border-line bg-surface hover:border-stone-300",
            )}
          >
            <span className="flex items-center gap-1.5 font-medium">
              <Icon className="h-4 w-4" aria-hidden /> {MODE_LABELS[m]}
              {n !== undefined && <span className="ml-auto rounded-full bg-stone-100 px-1.5 text-xs tabular-nums text-stone-700">{n}</span>}
            </span>
            <span className="mt-0.5 block text-xs text-muted">{MODE_HINTS[m]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
