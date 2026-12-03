"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Target,
  Trophy,
  X,
} from "lucide-react";
import { recordStudySession } from "@/actions/decks";
import { rateCard } from "@/actions/review";
import { MODE_LABELS, RATING_LABELS, isCorrect, type Rating, type StudyMode } from "@/lib/srs";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { cn, pluralize } from "@/lib/utils";

type StudyCard = { id: string; question: string; answer: string; deckTitle?: string };
type SaveState = "idle" | "saving" | "saved" | "error";

function shuffled<T>(items: T[]) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function StudySession({
  deck,
  cards: initialCards,
  backHref = deck.id ? `/decks/${deck.id}` : "/review",
  mode = "flashcard",
}: {
  /** id is null for a spaced-review session across several decks. */
  deck: { id: string | null; title: string };
  cards: StudyCard[];
  backHref?: string;
  mode?: StudyMode;
}) {
  // Freeze the cards for this session: the page may re-render (e.g. after results are
  // saved) with a different due list, which must not change the session in progress.
  const [cards] = useState(initialCards);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const allIds = useMemo(() => cards.map((c) => c.id), [cards]);

  const [order, setOrder] = useState<string[]>(allIds);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [marks, setMarks] = useState<Record<string, Rating>>({});
  const [finished, setFinished] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [isShuffled, setIsShuffled] = useState(mode === "random");
  // Spaced-repetition updates: sent once per card per round, one at a time.
  const rated = useRef(new Set<string>());
  const rateQueue = useRef<Promise<void>>(Promise.resolve());
  const [rateFailures, setRateFailures] = useState(0);
  const [round, setRound] = useState(1);
  const startedAt = useRef(0);
  const recorded = useRef(false);

  useEffect(() => {
    startedAt.current = Date.now();
  }, [round]);

  const currentId = order[index]!;
  const current = byId.get(currentId)!;
  const markedCount = order.filter((id) => id in marks).length;
  const progress = order.length ? (markedCount / order.length) * 100 : 0;

  const [duration, setDuration] = useState(0);
  const lastPayload = useRef<Parameters<typeof recordStudySession>[0] | null>(null);

  const persist = useCallback(async () => {
    const payload = lastPayload.current;
    if (!payload || recorded.current) return;
    recorded.current = true;
    setSaveState("saving");
    try {
      const res = await recordStudySession(payload);
      setSaveState(res.ok ? "saved" : "error");
      if (!res.ok) recorded.current = false;
    } catch {
      recorded.current = false;
      setSaveState("error");
    }
  }, []);

  const complete = useCallback(
    (finalMarks: Record<string, Rating>) => {
      const durationSec = Math.round((Date.now() - startedAt.current) / 1000);
      const results = order
        .filter((id) => id in finalMarks)
        .map((id) => ({ cardId: id, known: isCorrect(finalMarks[id]!) }));
      setDuration(durationSec);
      setFinished(true);
      if (results.length) {
        lastPayload.current = { deckId: deck.id, mode, durationSec, results };
        // Save the session after the per-card ratings have gone through.
        void rateQueue.current.then(persist);
      }
    },
    [order, deck.id, mode, persist],
  );

  const sendRating = useCallback(
    (cardId: string, rating: Rating) => {
      if (rated.current.has(cardId)) return;
      rated.current.add(cardId);
      rateQueue.current = rateQueue.current.then(async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await rateCard({ cardId, rating, mode });
            if (res.ok) return;
          } catch {
            // network error: retry once
          }
        }
        setRateFailures((n) => n + 1);
      });
    },
    [mode],
  );

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= order.length) return;
      setIndex(to);
      setFlipped(false);
    },
    [order.length],
  );

  const mark = useCallback(
    (rating: Rating) => {
      const next = { ...marks, [currentId]: rating };
      setMarks(next);
      sendRating(currentId, rating);
      // Move to the next unmarked card after this one (wrapping); finish when none are left.
      for (let step = 1; step <= order.length; step++) {
        const i = (index + step) % order.length;
        if (!(order[i]! in next)) {
          setIndex(i);
          setFlipped(false);
          return;
        }
      }
      // Every card is rated: show the summary.
      complete(next);
    },
    [marks, currentId, order, index, complete, sendRating],
  );

  function startRound(ids: string[], shuffle: boolean) {
    setOrder(shuffle ? shuffled(ids) : ids);
    setIsShuffled(shuffle);
    setIndex(0);
    setFlipped(false);
    setMarks({});
    setFinished(false);
    setSaveState("idle");
    recorded.current = false;
    rated.current = new Set();
    setRound((r) => r + 1);
  }

  function shuffleNow() {
    setOrder((o) => shuffled(o));
    setIsShuffled(true);
    setIndex(0);
    setFlipped(false);
  }

  // Keyboard shortcuts.
  useEffect(() => {
    if (finished) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, dialog")) return;
      const onButton = target.closest("button, a");
      switch (e.key) {
        case " ":
        case "Enter":
          if (onButton) return; // let buttons/links handle their own activation
          e.preventDefault();
          setFlipped((f) => !f);
          break;
        case "ArrowLeft":
          e.preventDefault();
          go(index - 1);
          break;
        case "ArrowRight":
          e.preventDefault();
          go(index + 1);
          break;
        case "ArrowUp":
        case "ArrowDown":
          e.preventDefault();
          setFlipped((f) => !f);
          break;
        case "1":
        case "2":
        case "3":
        case "4":
          if (flipped) mark(Number(e.key) as Rating);
          break;
        case "k":
          if (flipped) mark(3);
          break;
        case "p":
          if (flipped) mark(1);
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finished, flipped, go, index, mark]);

  if (finished) {
    return (
      <Summary
        deck={deck}
        backHref={backHref}
        order={order}
        marks={marks}
        byId={byId}
        saveState={saveState}
        onRetrySave={() => void persist()}
        onRestart={() => startRound(allIds, mode === "random")}
        onPracticeMissed={(ids) => startRound(ids, isShuffled)}
        durationSec={duration}
        mode={mode}
        rateFailures={rateFailures}
      />
    );
  }

  const mark_ = marks[currentId];

  return (
    <div className="animate-fade-up">
      <div className="mb-5 flex items-center justify-between gap-3">
        <Link href={backHref} className="inline-flex min-w-0 items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{deck.title}</span>
        </Link>
        {mode !== "flashcard" && <span className="hidden text-xs font-medium text-accent sm:inline">{MODE_LABELS[mode]} mode</span>}
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" onClick={shuffleNow} aria-label="Shuffle cards" title="Shuffle">
            <Shuffle className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Shuffle</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => startRound(allIds, mode === "random")} aria-label="Restart" title="Restart">
            <RotateCcw className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Restart</span>
          </Button>
        </div>
      </div>

      <div className="mb-4">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <span className="font-medium tabular-nums" aria-live="polite">
            Card {index + 1} <span className="text-muted">of {order.length}</span>
          </span>
          <span className="text-muted tabular-nums">
            {markedCount}/{order.length} reviewed
            {round > 1 || isShuffled ? (isShuffled ? " · shuffled" : "") : ""}
          </span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-stone-200"
          role="progressbar"
          aria-label="Study progress"
          aria-valuemin={0}
          aria-valuemax={order.length}
          aria-valuenow={markedCount}
        >
          <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* The card. key forces a fresh, unflipped card so the next answer never shows mid-animation. */}
      <div className="flip-scene">
        {/* The fade-in lives on this wrapper: opacity on the 3D element itself would flatten preserve-3d. */}
        <div key={currentId} className="card-enter">
          <div
            role="button"
            tabIndex={0}
            onClick={() => setFlipped((f) => !f)}
            data-flipped={flipped}
            aria-label={flipped ? "Showing answer. Click to show question." : "Showing question. Click to reveal answer."}
            className="flip-card block h-[min(22rem,55vh)] min-h-64 w-full cursor-pointer rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <CardFace label="Question" side="front" status={mark_ === undefined ? undefined : isCorrect(mark_)} hidden={flipped} sub={deck.id ? undefined : current.deckTitle}>
              {current.question}
            </CardFace>
            <CardFace label="Answer" side="back" status={mark_ === undefined ? undefined : isCorrect(mark_)} hidden={!flipped} sub={deck.id ? undefined : current.deckTitle}>
              {current.answer}
            </CardFace>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3" role="group" aria-label="How well did you know it?">
        <RatingGroup
          label="Need practice"
          icon={<Target className="h-4 w-4" aria-hidden />}
          tone="amber"
          ratings={[1, 2]}
          selected={mark_}
          disabled={!flipped}
          onRate={mark}
        />
        <RatingGroup
          label="Know it"
          icon={<Check className="h-4 w-4" aria-hidden />}
          tone="emerald"
          ratings={[3, 4]}
          selected={mark_}
          disabled={!flipped}
          onRate={mark}
        />
      </div>
      {!flipped && <p className="mt-2 text-center text-xs text-muted">Flip the card, then rate how confident you were.</p>}

      <div className="mt-6 flex items-center justify-between gap-3">
        <Button variant="secondary" onClick={() => go(index - 1)} disabled={index === 0}>
          <ChevronLeft className="h-4 w-4" aria-hidden /> Previous
        </Button>
        {index === order.length - 1 ? (
          <Button onClick={() => complete(marks)} disabled={markedCount === 0} title={markedCount === 0 ? "Rate at least one card first" : undefined}>
            Finish <Trophy className="h-4 w-4" aria-hidden />
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => go(index + 1)}>
            Next <ChevronRight className="h-4 w-4" aria-hidden />
          </Button>
        )}
      </div>

      <p className="mt-8 hidden items-center justify-center gap-2 text-xs text-muted sm:flex">
        <Keyboard className="h-3.5 w-3.5" aria-hidden />
        <Kbd>Space</Kbd> flip · <Kbd>←</Kbd> <Kbd>→</Kbd> navigate · <Kbd>1</Kbd>–<Kbd>4</Kbd> confidence · <Kbd>P</Kbd> need practice · <Kbd>K</Kbd> know it
      </p>
    </div>
  );
}

function RatingGroup({
  label,
  icon,
  tone,
  ratings,
  selected,
  disabled,
  onRate,
}: {
  label: string;
  icon: React.ReactNode;
  tone: "amber" | "emerald";
  ratings: [Rating, Rating];
  selected: Rating | undefined;
  disabled: boolean;
  onRate: (r: Rating) => void;
}) {
  const tones = {
    amber: { box: "border-amber-200", head: "text-amber-800", btn: "hover:bg-amber-50 text-amber-900", on: "bg-amber-100 ring-2 ring-amber-300" },
    emerald: {
      box: "border-emerald-200",
      head: "text-emerald-800",
      btn: "hover:bg-emerald-50 text-emerald-900",
      on: "bg-emerald-100 ring-2 ring-emerald-300",
    },
  }[tone];
  return (
    <div className={cn("rounded-xl border bg-surface p-2", tones.box, disabled && "opacity-50")}>
      <p className={cn("mb-1.5 flex items-center justify-center gap-1.5 text-sm font-semibold", tones.head)}>
        {icon} {label}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {ratings.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => onRate(r)}
            disabled={disabled}
            aria-pressed={selected === r}
            aria-label={`${label}: ${RATING_LABELS[r]} (${r})`}
            className={cn(
              "rounded-lg px-2 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed sm:text-sm",
              tones.btn,
              selected === r && tones.on,
            )}
          >
            {RATING_LABELS[r]}
            <span className="ml-1 hidden font-mono text-[10px] opacity-60 sm:inline">{r}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink">{children}</kbd>;
}

function CardFace({
  label,
  side,
  status,
  hidden,
  children,
  sub,
}: {
  label: string;
  side: "front" | "back";
  status: boolean | undefined;
  hidden: boolean;
  children: string;
  sub?: string;
}) {
  return (
    <div
      className={cn(
        "flip-face flex flex-col rounded-2xl border p-6 shadow-sm sm:p-8",
        side === "back" ? "flip-back border-accent/30 bg-accent-soft/40" : "border-line bg-surface",
      )}
      aria-hidden={hidden}
    >
      <div className="flex items-center justify-between">
        <span className={cn("text-xs font-semibold tracking-wider uppercase", side === "back" ? "text-accent" : "text-muted")}>
          {label}
        </span>
        {status !== undefined && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
              status ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700",
            )}
          >
            {status ? <Check className="h-3 w-3" /> : <Target className="h-3 w-3" />}
            {status ? "Known" : "Practice"}
          </span>
        )}
      </div>
      <div className="flex flex-1 items-center justify-center overflow-y-auto py-4">
        <p className="text-center text-xl font-medium whitespace-pre-wrap text-ink text-balance sm:text-2xl">{children}</p>
      </div>
      <span className="text-center text-xs text-muted">
        {sub && <span className="mb-1 block truncate">{sub}</span>}
        {side === "front" ? "Tap to reveal answer" : "Tap to see question"}
      </span>
    </div>
  );
}

function Summary({
  deck,
  backHref,
  order,
  marks,
  byId,
  saveState,
  onRetrySave,
  onRestart,
  onPracticeMissed,
  durationSec,
  mode,
  rateFailures,
}: {
  deck: { id: string | null; title: string };
  backHref: string;
  order: string[];
  marks: Record<string, Rating>;
  byId: Map<string, StudyCard>;
  saveState: SaveState;
  onRetrySave: () => void;
  onRestart: () => void;
  onPracticeMissed: (ids: string[]) => void;
  durationSec: number;
  mode: StudyMode;
  rateFailures: number;
}) {
  const known = order.filter((id) => id in marks && isCorrect(marks[id]!));
  const practice = order.filter((id) => id in marks && !isCorrect(marks[id]!));
  const byRating = ([1, 2, 3, 4] as Rating[]).map((r) => ({ r, n: order.filter((id) => marks[id] === r).length }));
  const skipped = order.filter((id) => !(id in marks));
  const rated = known.length + practice.length;
  const pct = rated ? Math.round((known.length / rated) * 100) : 0;
  const minutes = Math.floor(durationSec / 60);
  const seconds = durationSec % 60;

  const message =
    pct === 100 ? "Perfect round!" : pct >= 80 ? "Great work!" : pct >= 50 ? "Solid progress." : "Keep at it. Practice makes permanent.";

  return (
    <div className="animate-fade-up">
      <Link href={backHref} className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {deck.title}
      </Link>

      <Card className="p-6 text-center sm:p-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Trophy className="h-7 w-7" aria-hidden />
        </div>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">
          {mode === "review" ? "Review complete" : mode === "difficult" ? "Difficult cards done" : "Deck complete"}
        </h1>
        <p className="mt-1 text-muted">{message}</p>
        <p className="mt-1 text-xs text-muted">{MODE_LABELS[mode]} mode</p>

        <div className="mx-auto mt-8 grid max-w-md grid-cols-3 gap-3">
          <Stat value={`${pct}%`} label="Score" />
          <Stat value={known.length} label="Correct" tone="text-emerald-600" />
          <Stat value={practice.length} label="Incorrect" tone="text-amber-600" />
        </div>

        <dl className="mx-auto mt-4 grid max-w-md grid-cols-4 gap-2 text-xs" aria-label="Confidence ratings">
          {byRating.map(({ r, n }) => (
            <div key={r} className="rounded-lg border border-line px-2 py-1.5">
              <dt className="text-muted">{RATING_LABELS[r]}</dt>
              <dd className="font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>

        <div className="mx-auto mt-5 flex h-2.5 max-w-md overflow-hidden rounded-full bg-stone-200" aria-hidden>
          <div className="bg-emerald-500" style={{ width: `${(known.length / order.length) * 100}%` }} />
          <div className="bg-amber-400" style={{ width: `${(practice.length / order.length) * 100}%` }} />
        </div>
        <p className="mt-3 text-sm text-muted">
          {pluralize(rated, "card")} reviewed
          {skipped.length > 0 && <> · {skipped.length} skipped</>} · {minutes > 0 ? `${minutes}m ` : ""}
          {seconds}s
        </p>

        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted" role="status">
          {saveState === "saving" && (
            <>
              <Spinner className="h-3 w-3" /> Saving your results…
            </>
          )}
          {saveState === "saved" && (
            <>
              <Check className="h-3 w-3 text-emerald-600" /> Results saved · next reviews scheduled
            </>
          )}
          {saveState === "error" && (
            <span className="text-red-600">
              <X className="mr-1 inline h-3 w-3" />
              Couldn&apos;t save results.{" "}
              <button className="font-medium underline" onClick={onRetrySave}>
                Retry
              </button>
            </span>
          )}
        </p>
        {rateFailures > 0 && (
          <p className="mt-1 text-xs text-red-600" role="alert">
            {rateFailures} rating{rateFailures === 1 ? "" : "s"} couldn&apos;t be saved to your review schedule.
          </p>
        )}

        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          {practice.length + skipped.length > 0 && (
            <Button onClick={() => onPracticeMissed([...practice, ...skipped])}>
              <Target className="h-4 w-4" aria-hidden /> Practice {practice.length + skipped.length} missed
            </Button>
          )}
          <Button variant="secondary" onClick={onRestart}>
            <RefreshCw className="h-4 w-4" aria-hidden /> Study again
          </Button>
          <ButtonLink href="/analytics" variant="ghost">View analytics</ButtonLink>
        </div>
      </Card>

      {practice.length > 0 && (
        <section className="mt-8" aria-labelledby="practice-heading">
          <h2 id="practice-heading" className="mb-3 text-sm font-semibold tracking-wide text-muted uppercase">
            Cards to practice
          </h2>
          <ul className="space-y-2">
            {practice.map((id) => {
              const c = byId.get(id)!;
              return (
                <li key={id}>
                  <Card className="grid gap-1 p-4 sm:grid-cols-2 sm:gap-4">
                    <p className="font-medium whitespace-pre-wrap">{c.question}</p>
                    <p className="text-stone-600 whitespace-pre-wrap">{c.answer}</p>
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Stat({ value, label, tone }: { value: string | number; label: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-stone-50 px-3 py-4">
      <div className={cn("text-2xl font-semibold tabular-nums", tone)}>{value}</div>
      <div className="mt-0.5 text-xs text-muted">{label}</div>
    </div>
  );
}
