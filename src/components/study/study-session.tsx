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
  Undo2,
  X,
} from "lucide-react";
import { recordStudySession } from "@/actions/decks";
import { rateCard, undoRating } from "@/actions/review";
import {
  MASTERY_LEVELS,
  MODE_LABELS,
  RATING_LABELS,
  isCorrect,
  masteryLevel,
  type FlashcardMode,
  type MasteryInput,
  type Rating,
} from "@/lib/srs";
import { shuffle } from "@/lib/quiz";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { cn, pluralize } from "@/lib/utils";
import { Kbd } from "@/components/ui/kbd";
import { MasteryBadge, MasteryBar } from "./mastery";

type StudyCard = { id: string; question: string; answer: string; deckTitle?: string };
type SaveState = "idle" | "saving" | "saved" | "error";

/** One answer, kept so it can be undone. */
type Step = {
  cardId: string;
  index: number;
  /** The card's rating before this answer, if it had already been rated this round. */
  before: Rating | undefined;
  /** Set when this answer was sent to the review schedule (the first rating of the card this round). */
  logId: Promise<string | null> | null;
  stateBefore: MasteryInput | undefined;
};

/** Pixels a swipe must travel to change card. */
const SWIPE_DISTANCE = 70;
/** Answers that can be undone, newest first. */
const UNDO_DEPTH = 20;

export function StudySession({
  deck,
  cards: initialCards,
  backHref = deck.id ? `/decks/${deck.id}` : "/review",
  mode = "flashcard",
  states: initialStates = {},
}: {
  /** id is null for a spaced-review session across several decks. */
  deck: { id: string | null; title: string };
  cards: StudyCard[];
  backHref?: string;
  mode?: FlashcardMode;
  /** Each card's review state before the session, for mastery levels. */
  states?: Record<string, MasteryInput>;
}) {
  // Freeze the cards for this session: the page may re-render (e.g. after results are
  // saved) with a different due list, which must not change the session in progress.
  const [cards] = useState(initialCards);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const allIds = useMemo(() => cards.map((c) => c.id), [cards]);

  const [order, setOrder] = useState<string[]>(allIds);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<"next" | "prev" | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [marks, setMarks] = useState<Record<string, Rating>>({});
  const [states, setStates] = useState(initialStates);
  const [steps, setSteps] = useState<Step[]>([]);
  const [undoError, setUndoError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [isShuffled, setIsShuffled] = useState(mode === "random");
  // Spaced-repetition updates: sent once per card per round, one at a time, in order.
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
      setSteps([]);
      if (results.length) {
        lastPayload.current = { deckId: deck.id, mode, durationSec, results };
        // Save the session after the per-card ratings have gone through.
        void rateQueue.current.then(persist);
      }
    },
    [order, deck.id, mode, persist],
  );

  /** Queue a rating for the review schedule; resolves to its log id (for undo), or null if it failed. */
  const sendRating = useCallback(
    (cardId: string, rating: Rating): Promise<string | null> | null => {
      if (rated.current.has(cardId)) return null;
      rated.current.add(cardId);
      let resolve!: (id: string | null) => void;
      const logId = new Promise<string | null>((r) => (resolve = r));
      rateQueue.current = rateQueue.current.then(async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await rateCard({ cardId, rating, mode });
            if (res.ok) {
              const { intervalDays, repetitions, reviewCount, lastRating } = res.data;
              setStates((s) => ({ ...s, [cardId]: { intervalDays, repetitions, reviewCount, lastRating } }));
              resolve(res.data.logId);
              return;
            }
          } catch {
            // network error: retry once
          }
        }
        setRateFailures((n) => n + 1);
        resolve(null);
      });
      return logId;
    },
    [mode],
  );

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= order.length || to === index) return;
      setDir(to > index ? "next" : "prev");
      setIndex(to);
      setFlipped(false);
    },
    [order.length, index],
  );

  const mark = useCallback(
    (rating: Rating) => {
      const next = { ...marks, [currentId]: rating };
      setMarks(next);
      setUndoError(null);
      const logId = sendRating(currentId, rating);
      setSteps((s) => [{ cardId: currentId, index, before: marks[currentId], logId, stateBefore: states[currentId] }, ...s].slice(0, UNDO_DEPTH));
      // Move to the next unmarked card after this one (wrapping); finish when none are left.
      for (let step = 1; step <= order.length; step++) {
        const i = (index + step) % order.length;
        if (!(order[i]! in next)) {
          setDir("next");
          setIndex(i);
          setFlipped(false);
          return;
        }
      }
      // Every card is rated: show the summary.
      complete(next);
    },
    [marks, currentId, order, index, complete, sendRating, states],
  );

  /** Take back the last answer: the card comes back, answer showing, and its schedule is restored. */
  const undo = useCallback(() => {
    const [last, ...rest] = steps;
    if (!last) return;
    setSteps(rest);
    setUndoError(null);
    setMarks((m) => {
      const n = { ...m };
      if (last.before === undefined) delete n[last.cardId];
      else n[last.cardId] = last.before;
      return n;
    });
    setDir("prev");
    setIndex(last.index);
    setFlipped(true);
    if (!last.logId) return;
    rated.current.delete(last.cardId);
    setStates((s) => {
      const n = { ...s };
      if (last.stateBefore) n[last.cardId] = last.stateBefore;
      else delete n[last.cardId];
      return n;
    });
    const logId = last.logId;
    // Chained after the rating itself, so the undo can never overtake it.
    rateQueue.current = rateQueue.current.then(async () => {
      const id = await logId;
      if (!id) {
        setRateFailures((n) => Math.max(0, n - 1));
        return;
      }
      try {
        const res = await undoRating(id);
        if (!res.ok) setUndoError(res.error);
      } catch {
        setUndoError("Couldn't undo that answer. Check your connection.");
      }
    });
  }, [steps]);

  function startRound(ids: string[], shuffled: boolean) {
    setOrder(shuffled ? shuffle(ids) : ids);
    setIsShuffled(shuffled);
    setIndex(0);
    setDir(null);
    setFlipped(false);
    setMarks({});
    setSteps([]);
    setUndoError(null);
    setFinished(false);
    setSaveState("idle");
    recorded.current = false;
    rated.current = new Set();
    setRound((r) => r + 1);
  }

  function shuffleNow() {
    setOrder((o) => shuffle(o));
    setIsShuffled(true);
    setIndex(0);
    setDir("next");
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
        case "z":
        case "u":
          e.preventDefault();
          undo();
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finished, flipped, go, index, mark, undo]);

  // Swipe left for the next card, right for the previous one (touch and pen; the mouse clicks).
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; axis: "x" | "y" | null } | null>(null);
  /** When a swipe ended: the click some browsers fire right after it mustn't flip the card. */
  const swipedAt = useRef(0);

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" || !e.isPrimary) return;
    drag.current = { x: e.clientX, y: e.clientY, dx: 0, axis: null };
    surface.current?.classList.remove("is-settling");
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis && Math.hypot(dx, dy) > 8) {
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (d.axis === "x") (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (d.axis !== "x") return;
    // Resist past the first and last card.
    const atEdge = (dx > 0 && index === 0) || (dx < 0 && index === order.length - 1);
    d.dx = atEdge ? dx / 4 : dx;
    if (surface.current) surface.current.style.translate = `${d.dx}px 0`;
  }
  function onPointerEnd() {
    const d = drag.current;
    drag.current = null;
    if (!d || d.axis !== "x") return;
    swipedAt.current = performance.now();
    const el = surface.current;
    if (el) {
      el.classList.add("is-settling");
      el.style.translate = "";
    }
    if (d.dx <= -SWIPE_DISTANCE) go(index + 1);
    else if (d.dx >= SWIPE_DISTANCE) go(index - 1);
  }

  if (finished) {
    return (
      <Summary
        deck={deck}
        backHref={backHref}
        order={order}
        marks={marks}
        byId={byId}
        states={states}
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
  const level = masteryLevel(states[currentId]);

  return (
    <div className="animate-fade-up">
      <h1 className="sr-only">{mode === "flashcard" ? `Studying ${deck.title}` : `${MODE_LABELS[mode]}: ${deck.title}`}</h1>
      {/* Tells a screen reader the card as it changes: each new question, and the answer once flipped. */}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {flipped ? `Answer: ${current.answer}` : `Card ${index + 1} of ${order.length}. Question: ${current.question}`}
      </p>
      <div className="mb-5 flex items-center justify-between gap-3">
        <Link href={backHref} className="inline-flex min-w-0 items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{deck.title}</span>
        </Link>
        {mode !== "flashcard" && <span className="hidden text-xs font-medium text-accent sm:inline">{MODE_LABELS[mode]}</span>}
        <div className="flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={undo}
            disabled={steps.length === 0}
            aria-label="Undo last answer"
            title="Undo last answer (Z)"
          >
            <Undo2 className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Undo</span>
          </Button>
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
          <span className="font-medium tabular-nums">
            Card {index + 1} <span className="text-muted">of {order.length}</span>
          </span>
          <span className="flex items-center gap-2 text-muted tabular-nums">
            {isShuffled && <span className="rounded-md bg-sunken px-1.5 text-xs font-medium text-ink-soft">Shuffled</span>}
            <span id="study-progress-label">{markedCount}/{order.length} answered</span>
          </span>
        </div>
        <progress className="meter" value={markedCount} max={order.length} aria-labelledby="study-progress-label" />
      </div>

      {/* The card. key forces a fresh, unflipped card so the next answer never shows mid-animation. */}
      <div
        ref={surface}
        className="flip-scene swipe-surface"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {/* The entry motion lives on this wrapper: opacity on the 3D element itself would flatten preserve-3d. */}
        <div key={`${currentId}:${round}`} className="card-enter" data-dir={dir ?? undefined}>
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              if (performance.now() - swipedAt.current < 400) return;
              setFlipped((f) => !f);
            }}
            data-flipped={flipped}
            className="flip-card block h-[min(24rem,56vh)] min-h-72 w-full cursor-pointer rounded-xl text-left select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <CardFace label="Question" side="front" status={mark_ === undefined ? undefined : isCorrect(mark_)} hidden={flipped} sub={deck.id ? undefined : current.deckTitle} level={level}>
              {current.question}
            </CardFace>
            <CardFace label="Answer" side="back" status={mark_ === undefined ? undefined : isCorrect(mark_)} hidden={!flipped} sub={deck.id ? undefined : current.deckTitle} level={level}>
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
      {undoError && (
        <p className="mt-2 text-center text-xs text-danger" role="alert">
          {undoError}
        </p>
      )}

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

      <p className="mt-6 text-center text-xs text-muted [@media(hover:hover)]:hidden">
        Tap the card to flip it. Swipe left or right to move between cards.
      </p>
      <div className="mt-8 hidden items-start justify-center gap-3 text-xs text-muted [@media(hover:hover)]:sm:flex">
        <Keyboard className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <ul className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Keyboard shortcuts">
          <li><Kbd>Space</Kbd> flip</li>
          <li><Kbd>←</Kbd> <Kbd>→</Kbd> previous, next</li>
          <li><Kbd>1</Kbd>–<Kbd>4</Kbd> how sure you were</li>
          <li><Kbd>P</Kbd> need practice</li>
          <li><Kbd>K</Kbd> know it</li>
          <li><Kbd>Z</Kbd> undo</li>
        </ul>
      </div>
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
    amber: { box: "border-warning-line", head: "text-warning-ink", btn: "hover:bg-warning-soft text-warning-ink", on: "bg-warning-soft ring-2 ring-warning-line" },
    emerald: {
      box: "border-success-line",
      head: "text-success-ink",
      btn: "hover:bg-success-soft text-success-ink",
      on: "bg-success-soft ring-2 ring-success-line",
    },
  }[tone];
  return (
    <div className={cn("rounded-xl border bg-surface p-2", tones.box)}>
      <p className={cn("mb-1.5 flex items-center justify-center gap-1.5 text-sm font-semibold", tones.head)}>
        {icon} {label}
      </p>
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={label}>
        {ratings.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => onRate(r)}
            disabled={disabled}
            aria-pressed={selected === r}
            aria-keyshortcuts={String(r)}
            className={cn(
              "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55",
              tones.btn,
              selected === r && tones.on,
            )}
          >
            {RATING_LABELS[r]}
            <span className="hidden h-5 min-w-5 items-center justify-center rounded border border-current/25 text-2xs font-semibold opacity-75 sm:inline-flex" aria-hidden>
              {r}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CardFace({
  label,
  side,
  status,
  hidden,
  children,
  sub,
  level,
}: {
  label: string;
  side: "front" | "back";
  status: boolean | undefined;
  hidden: boolean;
  children: string;
  sub?: string;
  level: (typeof MASTERY_LEVELS)[number];
}) {
  return (
    <div
      className={cn(
        "flip-face flex flex-col overflow-hidden rounded-xl border border-line-strong shadow-md",
        side === "back" ? "flip-back index-card-back" : "index-card",
      )}
      aria-hidden={hidden}
    >
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 px-6 sm:px-8">
        <span className={cn("truncate text-sm font-semibold", side === "back" ? "text-accent" : "text-muted")}>
          {label}
          {sub && <span className="font-normal text-muted"> from {sub}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {status !== undefined && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
                status ? "bg-success-soft text-success-ink" : "bg-warning-soft text-warning-ink",
              )}
            >
              {status ? <Check className="h-3 w-3" aria-hidden /> : <Target className="h-3 w-3" aria-hidden />}
              {status ? "Known" : "Practice"}
            </span>
          )}
          <MasteryBadge level={level} />
        </span>
      </div>
      <div className={cn("flex flex-1 overflow-y-auto px-6 pb-3 sm:px-8", side === "back" ? "items-center pt-2" : "")}>
        <p
          className={cn(
            "w-full font-display text-xl leading-8 font-medium whitespace-pre-wrap text-ink sm:text-2xl sm:leading-8",
            side === "back" && "text-center text-balance",
          )}
        >
          {children}
        </p>
      </div>
      <span className="shrink-0 px-6 pb-3 text-right text-xs text-muted sm:px-8">
        {side === "front" ? "Tap or press Space to flip" : "Tap to see the question"}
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
  states,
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
  states: Record<string, MasteryInput>;
  saveState: SaveState;
  onRetrySave: () => void;
  onRestart: () => void;
  onPracticeMissed: (ids: string[]) => void;
  durationSec: number;
  mode: FlashcardMode;
  rateFailures: number;
}) {
  const known = order.filter((id) => id in marks && isCorrect(marks[id]!));
  const practice = order.filter((id) => id in marks && !isCorrect(marks[id]!));
  const byRating = ([1, 2, 3, 4] as Rating[]).map((r) => ({ r, n: order.filter((id) => marks[id] === r).length }));
  const skipped = order.filter((id) => !(id in marks));
  const rated = known.length + practice.length;
  const pct = rated ? Math.round((known.length / rated) * 100) : 0;
  const levels = MASTERY_LEVELS.map((m) => ({ m, n: order.filter((id) => masteryLevel(states[id]) === m).length }));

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
        <p className="mt-1 text-xs text-muted">{MODE_LABELS[mode]}</p>

        <div className="mx-auto mt-8 grid max-w-md grid-cols-3 gap-3">
          <Stat value={`${pct}%`} label="Score" />
          <Stat value={known.length} label="Correct" tone="text-success" />
          <Stat value={practice.length} label="Incorrect" tone="text-warning-ink" />
        </div>

        <dl className="mx-auto mt-4 grid max-w-md grid-cols-4 gap-2 text-xs" aria-label="Confidence ratings">
          {byRating.map(({ r, n }) => (
            <div key={r} className="rounded-lg border border-line px-2 py-1.5">
              <dt className="text-muted">{RATING_LABELS[r]}</dt>
              <dd className="font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>

        <div className="mx-auto mt-5 flex h-2.5 max-w-md overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="bg-success" style={{ width: `${(known.length / order.length) * 100}%` }} />
          <div className="bg-warning" style={{ width: `${(practice.length / order.length) * 100}%` }} />
        </div>
        <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-muted">
          <li>{pluralize(rated, "card")} answered</li>
          {skipped.length > 0 && <li>{skipped.length} skipped</li>}
          <li>{formatDuration(durationSec)}</li>
        </ul>

        <div className="mx-auto mt-6 max-w-md text-left">
          <h2 className="mb-2 text-sm font-semibold text-ink">Mastery after this session</h2>
          <MasteryBar counts={Object.fromEntries(levels.map(({ m, n }) => [m, n])) as Record<(typeof MASTERY_LEVELS)[number], number>} />
        </div>

        <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-muted" role="status">
          {saveState === "saving" && (
            <>
              <Spinner className="h-3 w-3" /> Saving your results…
            </>
          )}
          {saveState === "saved" && (
            <>
              <Check className="h-3 w-3 text-success" aria-hidden /> Results saved, and next reviews scheduled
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
        {rateFailures > 0 && (
          <p className="mt-1 text-xs text-danger" role="alert">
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
          <h2 id="practice-heading" className="mb-3 text-lg font-semibold text-ink">
            Cards to practice
          </h2>
          <ul className="space-y-2">
            {practice.map((id) => {
              const c = byId.get(id)!;
              return (
                <li key={id}>
                  <Card className="grid gap-1 p-4 sm:grid-cols-2 sm:gap-4">
                    <p className="font-medium whitespace-pre-wrap">{c.question}</p>
                    <p className="text-ink-soft whitespace-pre-wrap">{c.answer}</p>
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

export function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  return `${m > 0 ? `${m}m ` : ""}${sec % 60}s`;
}

export function Stat({ value, label, tone }: { value: string | number; label: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-canvas px-3 py-4">
      <div className={cn("text-2xl font-semibold tabular-nums", tone)}>{value}</div>
      <div className="mt-0.5 text-xs text-muted">{label}</div>
    </div>
  );
}
