"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronRight, Keyboard, Undo2, X } from "lucide-react";
import { buildQuiz, gradeWritten, type Question, type QuizCard } from "@/lib/quiz";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { QuizHeader, QuizProgress, QuizResults, useElapsed, useQuizRecorder, type AnswerRecord } from "./quiz-shared";

type QuizKind = "choice" | "truefalse" | "written";

/** What an answer looked like when it was given, so the feedback can be shown again after undo. */
type Given = AnswerRecord & { choice?: number; truth?: boolean };

/** Multiple choice, true or false, and written answer: one question at a time, with feedback after each. */
export function QuizSession({
  deck,
  mode,
  cards,
  questions: initialQuestions,
  backHref,
  studyHref,
}: {
  deck: { id: string; title: string };
  mode: QuizKind;
  cards: QuizCard[];
  /** Built on the server, so the first render matches; later quizzes are built in the browser. */
  questions: Question[];
  backHref: string;
  studyHref: string;
}) {
  // Frozen for the session: saving results re-renders the page with a different random quiz.
  const [questions, setQuestions] = useState(initialQuestions);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(Given | undefined)[]>([]);
  const [finished, setFinished] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { saveState, record, retry, reset } = useQuizRecorder(deck.id, mode);
  const { elapsed, read, restart } = useElapsed(!finished);

  const q = questions[index]!;
  const answered = answers[index];
  const answeredCount = answers.filter(Boolean).length;
  const score = answers.filter((a) => a?.correct).length;
  const nextButton = useRef<HTMLButtonElement>(null);

  const answer = useCallback(
    (given: Given) => {
      if (answers[index]) return;
      setAnswers((a) => {
        const n = [...a];
        n[index] = given;
        return n;
      });
    },
    [answers, index],
  );

  // After answering, put focus on "Next" so Enter carries on. On a new question, move focus to it
  // (the Next button it was on is now disabled), so keyboard and screen reader users land on the prompt.
  // Written questions focus their own input instead.
  const prompt = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (answered) nextButton.current?.focus();
    else if (q.kind !== "written" && (document.activeElement === document.body || document.activeElement === nextButton.current)) {
      prompt.current?.focus();
    }
  }, [answered, q.kind, index, attempt]);

  const next = useCallback(() => {
    if (!answers[index]) return;
    if (index < questions.length - 1) {
      setIndex(index + 1);
      return;
    }
    setFinished(true);
    record(answers.filter((a): a is Given => !!a), read());
  }, [answers, index, questions.length, record, read]);

  /** Take back the last answer and ask that question again. */
  const undo = useCallback(() => {
    const at = answers[index] ? index : index - 1;
    if (at < 0 || !answers[at]) return;
    setAnswers((a) => {
      const n = [...a];
      n[at] = undefined;
      return n;
    });
    setIndex(at);
  }, [answers, index]);

  function start(fromCards: QuizCard[]) {
    setQuestions(buildQuiz(mode, fromCards));
    setIndex(0);
    setAnswers([]);
    setFinished(false);
    setAttempt((n) => n + 1);
    reset();
    restart();
  }

  const choose = useCallback(
    (i: number) => {
      if (q.kind !== "choice" || i >= q.options.length) return;
      answer({ cardId: q.cardId, prompt: q.prompt, given: q.options[i]!, expected: q.options[q.correct]!, correct: i === q.correct, choice: i });
    },
    [q, answer],
  );
  const judge = useCallback(
    (truth: boolean) => {
      if (q.kind !== "truefalse") return;
      answer({
        cardId: q.cardId,
        prompt: `${q.prompt}\n→ ${q.shown}`,
        given: truth ? "True" : "False",
        expected: q.isTrue ? "True" : `False (the answer is “${q.answer}”)`,
        correct: truth === q.isTrue,
        truth,
      });
    },
    [q, answer],
  );

  // Keyboard: 1–4 pick an option, T/F judge, Enter or → next, Z undo.
  useEffect(() => {
    if (finished) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = (e.target as HTMLElement).closest("input, textarea, select");
      if (typing) return;
      const k = e.key.toLowerCase();
      if (!answered) {
        if (q.kind === "choice" && /^[1-9]$/.test(k)) choose(Number(k) - 1);
        else if (q.kind === "truefalse" && (k === "t" || k === "f")) judge(k === "t");
      } else if (k === "arrowright") {
        e.preventDefault();
        next();
      }
      if (k === "z" || k === "u") {
        // Undo can put focus back in the answer field; don't let the key type itself there.
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finished, answered, q, choose, judge, next, undo]);

  if (finished) {
    return (
      <QuizResults
        deck={deck}
        backHref={backHref}
        studyHref={studyHref}
        mode={mode}
        answers={answers.filter((a): a is Given => !!a)}
        durationSec={elapsed}
        saveState={saveState}
        onRetrySave={() => void retry()}
        onRetryMissed={(ids) => start(cards.filter((c) => ids.includes(c.id)))}
        onRestart={() => start(cards)}
      />
    );
  }

  return (
    <div className="animate-fade-up">
      <QuizHeader deck={deck} backHref={backHref} mode={mode}>
        <Button variant="ghost" size="sm" onClick={undo} disabled={!answered && index === 0} aria-label="Undo last answer" title="Undo last answer (Z)">
          <Undo2 className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Undo</span>
        </Button>
      </QuizHeader>
      <QuizProgress
        id="quiz-progress"
        done={answeredCount}
        total={questions.length}
        label={`Question ${index + 1} of ${questions.length}`}
        extra={
          <>
            <span>
              {score} correct
            </span>
            <span aria-label={`${elapsed} seconds`}>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</span>
          </>
        }
      />

      <div key={`${attempt}:${index}`} className="card-enter" data-dir="next">
        <section className="index-card overflow-hidden rounded-xl border border-line-strong shadow-md" aria-labelledby="quiz-prompt">
          <div className="flex h-14 items-center px-6 text-sm font-semibold text-muted sm:px-8">
            {q.kind === "truefalse" ? "Is this the right answer?" : "Question"}
          </div>
          <div className="px-6 pb-6 sm:px-8">
            <h1 ref={prompt} tabIndex={-1} id="quiz-prompt" className="outline-none font-display text-xl leading-8 font-medium whitespace-pre-wrap text-ink sm:text-2xl">
              {q.prompt}
            </h1>
            {q.kind === "truefalse" && (
              <p className="mt-3 rounded-lg bg-surface/80 px-3 py-2 text-lg leading-8 whitespace-pre-wrap text-ink ring-1 ring-line">
                <span className="sr-only">Proposed answer: </span>
                {q.shown}
              </p>
            )}
          </div>
        </section>

        <div className="mt-5">
          {q.kind === "choice" && <ChoiceOptions q={q} answered={answered} onChoose={choose} />}
          {q.kind === "truefalse" && <TrueFalseOptions answered={answered} onJudge={judge} />}
          {q.kind === "written" && (
            <WrittenAnswer
              key={`${attempt}:${index}`}
              q={q}
              answered={answered}
              onAnswer={answer}
              onOverride={() =>
                setAnswers((a) => {
                  const n = [...a];
                  if (n[index]) n[index] = { ...n[index]!, correct: true };
                  return n;
                })
              }
            />
          )}
        </div>

        {answered && <Feedback given={answered} kind={q.kind} />}
      </div>

      <div className="mt-6 flex justify-end">
        <Button ref={nextButton} onClick={next} disabled={!answered}>
          {index === questions.length - 1 ? "See results" : "Next question"} <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>

      <div className="mt-8 hidden items-start justify-center gap-3 text-xs text-muted [@media(hover:hover)]:sm:flex">
        <Keyboard className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <ul className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Keyboard shortcuts">
          {q.kind === "choice" && <li><Kbd>1</Kbd>–<Kbd>{q.options.length}</Kbd> choose</li>}
          {q.kind === "truefalse" && <li><Kbd>T</Kbd> true <Kbd>F</Kbd> false</li>}
          {q.kind === "written" && <li><Kbd>Enter</Kbd> check</li>}
          <li><Kbd>Enter</Kbd> or <Kbd>→</Kbd> next</li>
          <li><Kbd>Z</Kbd> undo</li>
        </ul>
      </div>
    </div>
  );
}

const optionBase =
  "flex min-h-12 w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-base transition-colors active:translate-y-px disabled:cursor-default";

function optionTone(state: "idle" | "right" | "wrong" | "dim") {
  return {
    idle: "border-line-strong bg-surface hover:border-accent hover:bg-accent-soft/40",
    right: "border-success-line bg-success-soft text-success-ink",
    wrong: "border-danger bg-danger-soft text-danger",
    dim: "border-line bg-surface text-muted",
  }[state];
}

function ChoiceOptions({ q, answered, onChoose }: { q: Extract<Question, { kind: "choice" }>; answered?: Given; onChoose: (i: number) => void }) {
  return (
    <ol className="grid gap-2 sm:grid-cols-2" aria-label="Options">
      {q.options.map((opt, i) => {
        const state = !answered ? "idle" : i === q.correct ? "right" : i === answered.choice ? "wrong" : "dim";
        return (
          <li key={i}>
            <button type="button" className={cn(optionBase, optionTone(state))} onClick={() => onChoose(i)} disabled={!!answered}>
              <span
                className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md border border-current/30 text-xs font-semibold"
                aria-hidden
              >
                {state === "right" ? <Check className="h-3.5 w-3.5" /> : state === "wrong" ? <X className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="whitespace-pre-wrap">{opt}</span>
              {state === "right" && <span className="sr-only">(correct answer)</span>}
              {state === "wrong" && <span className="sr-only">(your answer, incorrect)</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function TrueFalseOptions({ answered, onJudge }: { answered?: Given; onJudge: (truth: boolean) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3" role="group" aria-label="True or false">
      {[true, false].map((v) => {
        const chosen = answered?.truth === v;
        const state = !answered ? "idle" : chosen ? (answered.correct ? "right" : "wrong") : "dim";
        return (
          <button key={String(v)} type="button" className={cn(optionBase, "justify-center font-semibold", optionTone(state))} onClick={() => onJudge(v)} disabled={!!answered}>
            {v ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
            {v ? "True" : "False"}
            <Kbd>{v ? "T" : "F"}</Kbd>
          </button>
        );
      })}
    </div>
  );
}

function WrittenAnswer({
  q,
  answered,
  onAnswer,
  onOverride,
}: {
  q: Extract<Question, { kind: "written" }>;
  answered?: Given;
  onAnswer: (g: Given) => void;
  onOverride: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!answered) input.current?.focus();
  }, [answered]);
  return (
    <form
      onSubmit={(e) => {
        // Native implicit submission: Enter submits, and IME composition is left alone.
        e.preventDefault();
        const value = input.current?.value ?? "";
        if (!value.trim()) {
          input.current?.focus();
          return;
        }
        const grade = gradeWritten(value, q.answer);
        onAnswer({ cardId: q.cardId, prompt: q.prompt, given: value.trim(), expected: q.answer, correct: grade !== "incorrect", close: grade === "close" });
      }}
    >
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        Your answer
      </label>
      <div className="flex gap-2">
        <input
          ref={input}
          id={id}
          name="answer"
          type="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          readOnly={!!answered}
          aria-invalid={answered ? !answered.correct : undefined}
          aria-describedby={`${id}-hint`}
          className={cn(
            "min-h-12 w-full rounded-xl border bg-surface px-4 text-base text-ink",
            !answered ? "border-line-strong" : answered.correct ? "border-success-line" : "border-danger",
          )}
        />
        {!answered && <Button type="submit" className="min-h-12 shrink-0">Check</Button>}
      </div>
      <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
        Capitals, punctuation and small typos don&apos;t count against you.
      </p>
      {answered && !answered.correct && (
        <button type="button" onClick={onOverride} className="mt-2 text-sm font-medium text-accent underline-offset-2 hover:underline">
          I was right: count it as correct
        </button>
      )}
    </form>
  );
}

function Feedback({ given, kind }: { given: Given; kind: QuizKind }) {
  return (
    <div
      role="status"
      className={cn(
        "mt-4 flex items-start gap-2 rounded-xl px-4 py-3 text-sm",
        given.correct ? "bg-success-soft text-success-ink" : "bg-danger-soft text-danger",
      )}
    >
      {given.correct ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
      <p>
        <strong className="font-semibold">{given.correct ? (given.close ? "Almost exactly right." : "Correct.") : "Not quite."}</strong>{" "}
        {given.close && <>Check the spelling: </>}
        {(!given.correct || given.close || kind === "truefalse") && (
          <span className="whitespace-pre-wrap">
            {kind === "truefalse" ? given.expected : <>The answer is “{given.expected}”.</>}
          </span>
        )}
      </p>
    </div>
  );
}
