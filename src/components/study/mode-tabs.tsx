import Link from "next/link";
import { Brain, CircleCheck, ClipboardCheck, Flame, Layers, ListChecks, PenLine, Puzzle, Shuffle } from "lucide-react";
import { FLASHCARD_MODES, MODE_LABELS, QUIZ_MODES, type StudyMode } from "@/lib/srs";
import type { ModeAvailability } from "@/lib/review";
import { cn } from "@/lib/utils";

const ICONS = {
  flashcard: Layers,
  random: Shuffle,
  review: Brain,
  difficult: Flame,
  choice: ListChecks,
  written: PenLine,
  truefalse: CircleCheck,
  match: Puzzle,
  exam: ClipboardCheck,
} as const;

export const MODE_HINTS: Record<StudyMode, string> = {
  flashcard: "Every card, in deck order",
  random: "Every card, shuffled",
  review: "Cards due by spaced repetition",
  difficult: "Cards you've missed or found hard",
  choice: "Pick the answer from four",
  written: "Type the answer",
  truefalse: "Is this the right answer?",
  match: "Pair questions with answers",
  exam: "Mixed questions, marked at the end",
};

/** Links to study a deck in each mode: flashcards (which update the review schedule) and quizzes. */
export function StudyModeTabs({
  base,
  mode,
  counts,
}: {
  base: string;
  mode?: StudyMode;
  counts?: Partial<Record<StudyMode, ModeAvailability>>;
}) {
  return (
    <nav aria-label="Study modes" className="space-y-4">
      <ModeGroup title="Flashcards" note="Your ratings set when each card comes back." modes={FLASHCARD_MODES} base={base} mode={mode} counts={counts} />
      <ModeGroup title="Quizzes" note="Test yourself. Quizzes don't change your review schedule." modes={QUIZ_MODES} base={base} mode={mode} counts={counts} />
    </nav>
  );
}

function ModeGroup({
  title,
  note,
  modes,
  base,
  mode,
  counts,
}: {
  title: string;
  note: string;
  modes: readonly StudyMode[];
  base: string;
  mode?: StudyMode;
  counts?: Partial<Record<StudyMode, ModeAvailability>>;
}) {
  const id = `modes-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
        <h2 id={id} className="text-sm font-semibold text-ink">{title}</h2>
        <p className="text-xs text-muted">{note}</p>
      </div>
      <ul className={cn("grid grid-cols-2 gap-2", modes.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3 lg:grid-cols-5")}>
        {modes.map((m) => {
          const Icon = ICONS[m];
          const info = counts?.[m];
          const body = (
            <>
              <span className="flex items-center gap-1.5 font-medium">
                <Icon className="h-4 w-4 shrink-0" aria-hidden /> {MODE_LABELS[m]}
                {info && !info.disabled && (
                  <span className="ml-auto rounded-full bg-sunken px-1.5 text-xs tabular-nums text-ink-soft">{info.count}</span>
                )}
              </span>
              <span className="mt-0.5 block text-xs text-muted">{info?.disabled ?? MODE_HINTS[m]}</span>
            </>
          );
          const box = "block h-full rounded-xl border px-3 py-2.5 text-sm transition-colors";
          return (
            <li key={m}>
              {info?.disabled ? (
                // Not a link: there's nothing to start. The reason is shown in place of the hint.
                <span className={cn(box, "border-line bg-sunken/50 text-muted")} aria-disabled="true">
                  {body}
                </span>
              ) : (
                <Link
                  href={m === "flashcard" ? base : `${base}?mode=${m}`}
                  aria-current={mode === m ? "page" : undefined}
                  className={cn(
                    box,
                    mode === m ? "border-accent bg-accent-soft/60 text-accent" : "border-line bg-surface hover:border-line-strong",
                  )}
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
