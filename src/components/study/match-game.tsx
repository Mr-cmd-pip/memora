"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { buildMatchRounds, shuffle, type MatchRound, type QuizCard } from "@/lib/quiz";
import { Button } from "@/components/ui/button";
import { cn, pluralize } from "@/lib/utils";
import { QuizHeader, QuizProgress, QuizResults, useElapsed, useQuizRecorder, type AnswerRecord } from "./quiz-shared";

type Tile = { side: "q" | "a"; cardId: string; text: string };

/** Lay out a round: questions in one column, answers shuffled in the other. */
function layout(round: MatchRound, answerOrder: string[]) {
  const byId = new Map(round.pairs.map((c) => [c.id, c]));
  return {
    questions: round.pairs.map((c) => ({ side: "q" as const, cardId: c.id, text: c.question })),
    answers: answerOrder.map((id) => ({ side: "a" as const, cardId: id, text: byId.get(id)!.answer })),
  };
}

/** Matching: pair each question with its answer, a round of up to six at a time. A wrong pair counts as a miss. */
export function MatchGame({
  deck,
  cards,
  rounds: initialRounds,
  answerOrders: initialOrders,
  backHref,
  studyHref,
}: {
  deck: { id: string; title: string };
  cards: QuizCard[];
  /** Built on the server (with the answer column's order) so the first render matches the browser's. */
  rounds: MatchRound[];
  answerOrders: string[][];
  backHref: string;
  studyHref: string;
}) {
  const [rounds, setRounds] = useState(initialRounds);
  const [orders, setOrders] = useState(initialOrders);
  const [roundIndex, setRoundIndex] = useState(0);
  const [selected, setSelected] = useState<Tile | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [missed, setMissed] = useState<Set<string>>(new Set());
  const [mistakes, setMistakes] = useState(0);
  const [wrong, setWrong] = useState<[string, string] | null>(null);
  const [finished, setFinished] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [announce, setAnnounce] = useState("");
  const { saveState, record, retry, reset } = useQuizRecorder(deck.id, "match");
  const { elapsed, read, restart } = useElapsed(!finished);
  const wrongTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wrongTimer.current), []);

  const round = rounds[roundIndex]!;
  const { questions, answers } = useMemo(() => layout(round, orders[roundIndex]!), [round, orders, roundIndex]);
  const total = rounds.reduce((n, r) => n + r.pairs.length, 0);
  const done = rounds.slice(0, roundIndex).reduce((n, r) => n + r.pairs.length, 0) + round.pairs.filter((p) => matched.has(p.id)).length;
  const roundDone = round.pairs.every((p) => matched.has(p.id));

  function pick(tile: Tile) {
    // A matched pair is done.
    if (matched.has(tile.cardId)) return;
    if (!selected || selected.side === tile.side) {
      setSelected(selected?.side === tile.side && selected.cardId === tile.cardId ? null : tile);
      return;
    }
    const q = selected.side === "q" ? selected : tile;
    const a = selected.side === "a" ? selected : tile;
    setSelected(null);
    if (q.cardId === a.cardId) {
      setMatched((m) => new Set(m).add(q.cardId));
      setAnnounce(`Matched: ${q.text}`);
      return;
    }
    // A wrong pair: the question's card counts as missed.
    setMissed((m) => new Set(m).add(q.cardId));
    setMistakes((n) => n + 1);
    setAnnounce("Not a match. Try again.");
    setWrong([q.cardId, a.cardId]);
    clearTimeout(wrongTimer.current);
    wrongTimer.current = setTimeout(() => setWrong(null), 700);
  }

  function nextRound() {
    if (roundIndex < rounds.length - 1) {
      setRoundIndex(roundIndex + 1);
      setSelected(null);
      return;
    }
    setFinished(true);
    record(results(), read());
  }

  function results(): AnswerRecord[] {
    return rounds.flatMap((r) =>
      r.pairs.map((c) => ({
        cardId: c.id,
        prompt: c.question,
        given: missed.has(c.id) ? "Matched with a wrong answer first" : c.answer,
        expected: c.answer,
        correct: !missed.has(c.id),
      })),
    );
  }

  function start(fromCards: QuizCard[]) {
    const next = buildMatchRounds(fromCards);
    setRounds(next);
    setOrders(next.map((r) => shuffle(r.pairs.map((p) => p.id))));
    setRoundIndex(0);
    setSelected(null);
    setMatched(new Set());
    setMissed(new Set());
    setMistakes(0);
    setWrong(null);
    setFinished(false);
    setAttempt((n) => n + 1);
    reset();
    restart();
  }

  if (finished) {
    return (
      <QuizResults
        deck={deck}
        backHref={backHref}
        studyHref={studyHref}
        mode="match"
        title="All matched"
        answers={results()}
        durationSec={elapsed}
        saveState={saveState}
        onRetrySave={() => void retry()}
        onRetryMissed={(ids) => start(cards.filter((c) => ids.includes(c.id)))}
        onRestart={() => start(cards)}
        extraStats={<p className="mt-3 text-sm text-muted">{pluralize(mistakes, "wrong pair")}</p>}
      />
    );
  }

  const tileClass = (t: Tile) => {
    const isMatched = matched.has(t.cardId);
    const isSelected = selected?.side === t.side && selected.cardId === t.cardId;
    const isWrong = wrong && ((t.side === "q" && wrong[0] === t.cardId) || (t.side === "a" && wrong[1] === t.cardId));
    return cn(
      "flex min-h-14 w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-sm break-words sm:px-3 sm:py-2.5 transition-[background-color,border-color,opacity] duration-200 active:translate-y-px",
      isMatched
        ? "cursor-default border-success-line bg-success-soft text-success-ink opacity-60"
        : isWrong
          ? "border-danger bg-danger-soft text-danger"
          : isSelected
            ? "border-accent bg-accent-soft text-ink ring-2 ring-accent/40"
            : "border-line-strong bg-surface text-ink hover:border-accent",
    );
  };

  const column = (tiles: Tile[], label: string) => (
    <ul className="space-y-2" aria-label={label}>
      {tiles.map((t) => (
        <li key={`${t.side}-${t.cardId}`}>
          <button
            type="button"
            className={tileClass(t)}
            onClick={() => pick(t)}
            disabled={matched.has(t.cardId)}
            aria-pressed={selected?.side === t.side && selected.cardId === t.cardId}
          >
            {matched.has(t.cardId) && <Check className="h-4 w-4 shrink-0" aria-hidden />}
            <span className="line-clamp-4 whitespace-pre-wrap">{t.text}</span>
            {matched.has(t.cardId) && <span className="sr-only">(matched)</span>}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="animate-fade-up">
      <QuizHeader deck={deck} backHref={backHref} mode="match">
        <Button variant="ghost" size="sm" onClick={() => start(cards)} aria-label="Restart" title="Restart">
          <RotateCcw className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Restart</span>
        </Button>
      </QuizHeader>
      <QuizProgress
        id="match-progress"
        done={done}
        total={total}
        label={rounds.length > 1 ? `Round ${roundIndex + 1} of ${rounds.length}` : `${done} of ${total} matched`}
        extra={
          <>
            <span>{pluralize(mistakes, "miss", "misses")}</span>
            <span aria-label={`${elapsed} seconds`}>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</span>
          </>
        }
      />
      <h1 className="mb-1 text-lg font-semibold">Match each question to its answer</h1>
      <p className="mb-4 text-sm text-muted">Pick a question, then its answer (or the other way round).</p>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      <div key={`${attempt}:${roundIndex}`} className="card-enter grid grid-cols-2 gap-2 sm:gap-3" data-dir="next">
        {column(questions, "Questions")}
        {column(answers, "Answers")}
      </div>

      <div className="mt-6 flex justify-end">
        <Button onClick={nextRound} disabled={!roundDone}>
          {roundIndex < rounds.length - 1 ? "Next round" : "See results"}
        </Button>
      </div>
    </div>
  );
}
