"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, RefreshCw, Target, Trophy, X } from "lucide-react";
import { recordStudySession } from "@/actions/decks";
import { MODE_LABELS, type QuizMode } from "@/lib/srs";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { cn, pluralize } from "@/lib/utils";
import { Stat, formatDuration } from "./study-session";

export type SaveState = "idle" | "saving" | "saved" | "error";

/** One answered question, as the results screen shows it. */
export type AnswerRecord = {
  cardId: string;
  prompt: string;
  /** What the person answered, in words ("True", the option text, what they typed). */
  given: string;
  /** The right answer, in the same words. */
  expected: string;
  correct: boolean;
  /** Typed answers accepted despite a small typo. */
  close?: boolean;
};

/**
 * Save a finished quiz as a study session. Misses become "Need practice" results, which is what
 * fills the Difficult cards mode. Quizzes never touch the spaced-repetition schedule.
 */
export function useQuizRecorder(deckId: string, mode: QuizMode) {
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const payload = useRef<Parameters<typeof recordStudySession>[0] | null>(null);
  const busy = useRef(false);

  const save = useCallback(async () => {
    if (!payload.current || busy.current) return;
    busy.current = true;
    setSaveState("saving");
    try {
      const res = await recordStudySession(payload.current);
      setSaveState(res.ok ? "saved" : "error");
      if (res.ok) payload.current = null;
    } catch {
      setSaveState("error");
    } finally {
      busy.current = false;
    }
  }, []);

  const record = useCallback(
    (answers: AnswerRecord[], durationSec: number) => {
      // One result per card: a card missed anywhere in the quiz counts as missed.
      const byCard = new Map<string, boolean>();
      for (const a of answers) byCard.set(a.cardId, (byCard.get(a.cardId) ?? true) && a.correct);
      if (!byCard.size) return;
      payload.current = { deckId, mode, durationSec, results: [...byCard].map(([cardId, known]) => ({ cardId, known })) };
      void save();
    },
    [deckId, mode, save],
  );

  const reset = useCallback(() => setSaveState("idle"), []);
  return { saveState, record, retry: save, reset };
}

/** Seconds since the quiz started, ticking once a second while `running`. Call `restart` for a new quiz. */
export function useElapsed(running: boolean) {
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(0);
  useEffect(() => {
    started.current = Date.now();
  }, []);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running]);
  const read = useCallback(() => Math.round((Date.now() - started.current) / 1000), []);
  const restart = useCallback(() => {
    started.current = Date.now();
    setElapsed(0);
  }, []);
  return { elapsed, read, restart };
}

/** The bar above every quiz: back link, mode, and actions. */
export function QuizHeader({ deck, backHref, mode, children }: { deck: { title: string }; backHref: string; mode: QuizMode; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <Link href={backHref} className="inline-flex min-w-0 items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
        <span className="truncate">{deck.title}</span>
      </Link>
      <span className="hidden text-xs font-medium text-accent sm:inline">{MODE_LABELS[mode]}</span>
      <div className="flex shrink-0 gap-1">{children}</div>
    </div>
  );
}

/** Progress through a quiz, as a native progress bar with a visible label. */
export function QuizProgress({ id, done, total, label, extra }: { id: string; done: number; total: number; label: string; extra?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
        <span id={id} className="font-medium tabular-nums">
          {label}
        </span>
        <span className="flex items-center gap-3 text-muted tabular-nums">{extra}</span>
      </div>
      <progress className="meter" value={done} max={Math.max(1, total)} aria-labelledby={id} />
    </div>
  );
}

/** The results screen shared by every quiz: score, time, and each miss with the right answer. */
export function QuizResults({
  deck,
  backHref,
  studyHref,
  mode,
  answers,
  durationSec,
  saveState,
  onRetrySave,
  onRetryMissed,
  onRestart,
  title,
  extraStats,
}: {
  deck: { title: string };
  backHref: string;
  /** Where to study the deck's difficult cards (misses land there). */
  studyHref: string;
  mode: QuizMode;
  answers: AnswerRecord[];
  durationSec: number;
  saveState: SaveState;
  onRetrySave: () => void;
  onRetryMissed: (cardIds: string[]) => void;
  onRestart: () => void;
  title?: string;
  extraStats?: React.ReactNode;
}) {
  const correct = answers.filter((a) => a.correct);
  const missed = answers.filter((a) => !a.correct);
  const pct = answers.length ? Math.round((correct.length / answers.length) * 100) : 0;
  const message =
    pct === 100 ? "Perfect score!" : pct >= 80 ? "Great work!" : pct >= 50 ? "Solid progress." : "Keep at it. Every miss shows you what to review.";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="animate-fade-up">
      <Link href={backHref} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {deck.title}
      </Link>
      <Card className="p-6 text-center sm:p-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Trophy className="h-7 w-7" aria-hidden />
        </div>
        <h1 ref={heading} tabIndex={-1} className="mt-4 text-2xl font-semibold tracking-tight outline-none">
          {title ?? `${MODE_LABELS[mode]} complete`}
        </h1>
        <p className="mt-1 text-muted">{message}</p>

        <div className="mx-auto mt-8 grid max-w-md grid-cols-3 gap-3">
          <Stat value={`${pct}%`} label="Score" />
          <Stat value={correct.length} label="Correct" tone="text-success" />
          <Stat value={missed.length} label="Incorrect" tone="text-warning-ink" />
        </div>
        {extraStats}
        <ul className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-muted">
          <li>{pluralize(answers.length, "question")}</li>
          <li>{formatDuration(durationSec)}</li>
        </ul>

        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted" role="status">
          {saveState === "saving" && (
            <>
              <Spinner className="h-3 w-3" /> Saving your results…
            </>
          )}
          {saveState === "saved" && (
            <>
              <Check className="h-3 w-3 text-success" aria-hidden /> Results saved{missed.length > 0 ? ". Missed cards are in Difficult cards." : ""}
            </>
          )}
          {saveState === "error" && (
            <span className="text-danger">
              <X className="mr-1 inline h-3 w-3" />
              Couldn&apos;t save results.{" "}
              <button className="font-medium underline" onClick={onRetrySave}>
                Retry
              </button>
            </span>
          )}
        </p>

        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          {missed.length > 0 && (
            <Button onClick={() => onRetryMissed([...new Set(missed.map((a) => a.cardId))])}>
              <Target className="h-4 w-4" aria-hidden /> Retry {pluralize(new Set(missed.map((a) => a.cardId)).size, "missed card")}
            </Button>
          )}
          <Button variant="secondary" onClick={onRestart}>
            <RefreshCw className="h-4 w-4" aria-hidden /> New quiz
          </Button>
          {missed.length > 0 && (
            <ButtonLink href={studyHref} variant="ghost">
              Review missed as flashcards
            </ButtonLink>
          )}
        </div>
      </Card>

      {missed.length > 0 && (
        <section className="mt-8" aria-labelledby="missed-heading">
          <h2 id="missed-heading" className="mb-3 text-lg font-semibold text-ink">
            Incorrect answers
          </h2>
          <ul className="space-y-2">
            {missed.map((a, i) => (
              <li key={`${a.cardId}-${i}`}>
                <Card className="p-4">
                  <p className="font-medium whitespace-pre-wrap">{a.prompt}</p>
                  <dl className="mt-2 grid gap-1 text-sm sm:grid-cols-[8rem_1fr]">
                    <dt className="text-muted">Your answer</dt>
                    <dd className={cn("whitespace-pre-wrap text-danger", !a.given && "italic")}>
                      <X className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                      {a.given || "No answer"}
                    </dd>
                    <dt className="text-muted">Correct answer</dt>
                    <dd className="whitespace-pre-wrap text-success-ink">
                      <Check className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                      {a.expected}
                    </dd>
                  </dl>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
