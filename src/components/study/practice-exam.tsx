"use client";

import { useId, useRef, useState } from "react";
import { AlertTriangle, ClipboardCheck } from "lucide-react";
import { buildExam, gradeWritten, type Question, type QuizCard } from "@/lib/quiz";
import { Button } from "@/components/ui/button";
import { cn, pluralize } from "@/lib/utils";
import { QuizHeader, QuizProgress, QuizResults, useElapsed, useQuizRecorder, type AnswerRecord } from "./quiz-shared";

type Response = string | undefined;

const KIND_LABELS = { choice: "Multiple choice", truefalse: "True or false", written: "Written" } as const;

/** Grade one exam answer into the shape the results screen shows. */
function grade(q: Question, r: Response): AnswerRecord {
  if (q.kind === "choice") {
    const i = r === undefined ? -1 : Number(r);
    return { cardId: q.cardId, prompt: q.prompt, given: q.options[i] ?? "", expected: q.options[q.correct]!, correct: i === q.correct };
  }
  if (q.kind === "truefalse") {
    return {
      cardId: q.cardId,
      prompt: `${q.prompt}\n→ ${q.shown}`,
      given: r === undefined ? "" : r === "true" ? "True" : "False",
      expected: q.isTrue ? "True" : `False (the answer is “${q.answer}”)`,
      correct: r !== undefined && (r === "true") === q.isTrue,
    };
  }
  const g = gradeWritten(r ?? "", q.answer);
  return { cardId: q.cardId, prompt: q.prompt, given: (r ?? "").trim(), expected: q.answer, correct: g !== "incorrect", close: g === "close" };
}

/** A practice exam: mixed questions on one page, marked only when you hand it in. */
export function PracticeExam({
  deck,
  cards,
  questions: initialQuestions,
  backHref,
  studyHref,
}: {
  deck: { id: string; title: string };
  cards: QuizCard[];
  questions: Question[];
  backHref: string;
  studyHref: string;
}) {
  const [questions, setQuestions] = useState(initialQuestions);
  const [responses, setResponses] = useState<Response[]>([]);
  const [graded, setGraded] = useState<AnswerRecord[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { saveState, record, retry, reset } = useQuizRecorder(deck.id, "exam");
  const { elapsed, read, restart } = useElapsed(!graded);
  const formId = useId();
  const warning = useRef<HTMLDivElement>(null);

  const answered = questions.filter((_, i) => (responses[i] ?? "").trim() !== "").length;
  const unanswered = questions.length - answered;

  function set(i: number, value: string) {
    setConfirming(false);
    setResponses((r) => {
      const n = [...r];
      n[i] = value;
      return n;
    });
  }

  function submit(force: boolean) {
    if (unanswered > 0 && !force) {
      setConfirming(true);
      requestAnimationFrame(() => warning.current?.focus());
      return;
    }
    const results = questions.map((q, i) => grade(q, responses[i]));
    setGraded(results);
    record(results, read());
    window.scrollTo({ top: 0 });
  }

  function start(fromCards: QuizCard[]) {
    setQuestions(buildExam(fromCards));
    setResponses([]);
    setGraded(null);
    setConfirming(false);
    setAttempt((n) => n + 1);
    reset();
    restart();
  }

  if (graded) {
    const byKind = (["choice", "truefalse", "written"] as const)
      .map((k) => {
        const of = questions.map((q, i) => ({ q, a: graded[i]! })).filter(({ q }) => q.kind === k);
        return { k, total: of.length, right: of.filter(({ a }) => a.correct).length };
      })
      .filter((x) => x.total > 0);
    return (
      <QuizResults
        deck={deck}
        backHref={backHref}
        studyHref={studyHref}
        mode="exam"
        title="Exam marked"
        answers={graded}
        durationSec={elapsed}
        saveState={saveState}
        onRetrySave={() => void retry()}
        onRetryMissed={(ids) => start(cards.filter((c) => ids.includes(c.id)))}
        onRestart={() => start(cards)}
        extraStats={
          <dl className="mx-auto mt-4 grid max-w-md grid-cols-3 gap-2 text-xs" aria-label="Score by question type">
            {byKind.map(({ k, total, right }) => (
              <div key={k} className="rounded-lg border border-line px-2 py-1.5">
                <dt className="text-muted">{KIND_LABELS[k]}</dt>
                <dd className="font-semibold tabular-nums">
                  {right}/{total}
                </dd>
              </div>
            ))}
          </dl>
        }
      />
    );
  }

  return (
    <div className="animate-fade-up">
      <QuizHeader deck={deck} backHref={backHref} mode="exam" />
      <div className="sticky top-14 z-10 -mx-4 bg-canvas/95 px-4 pt-2 backdrop-blur-sm sm:-mx-6 sm:px-6 lg:top-0">
        <QuizProgress
          id="exam-progress"
          done={answered}
          total={questions.length}
          label={`${answered} of ${questions.length} answered`}
          extra={<span aria-label={`${elapsed} seconds`}>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</span>}
        />
      </div>

      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <ClipboardCheck className="h-5 w-5 text-accent" aria-hidden /> Practice exam
        </h1>
        <p className="mt-1 text-sm text-muted">
          {pluralize(questions.length, "question")}, mixed types. Nothing is marked until you hand it in, so you can change any answer.
        </p>
      </div>

      <form
        id={formId}
        key={attempt}
        onSubmit={(e) => {
          e.preventDefault();
          submit(false);
        }}
        className="space-y-4"
        aria-label="Practice exam"
      >
        {questions.map((q, i) => (
          <ExamQuestion key={`${attempt}-${i}`} q={q} n={i + 1} value={responses[i]} onChange={(v) => set(i, v)} />
        ))}

        {confirming && (
          <div
            ref={warning}
            tabIndex={-1}
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning-ink outline-none sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              {pluralize(unanswered, "question")} {unanswered === 1 ? "is" : "are"} unanswered and will be marked wrong.
            </p>
            <Button type="button" variant="secondary" onClick={() => submit(true)}>
              Hand in anyway
            </Button>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <Button type="submit">Hand in exam</Button>
        </div>
      </form>
    </div>
  );
}

function ExamQuestion({ q, n, value, onChange }: { q: Question; n: number; value: Response; onChange: (v: string) => void }) {
  const id = useId();
  const name = `q${n}`;
  const radio = (v: string, label: React.ReactNode) => (
    <label
      key={v}
      className={cn(
        "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-sm transition-colors",
        value === v ? "border-accent bg-accent-soft/50" : "border-line-strong bg-surface hover:border-accent",
      )}
    >
      <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="h-4 w-4 shrink-0 accent-accent" />
      <span className="whitespace-pre-wrap">{label}</span>
    </label>
  );
  return (
    <fieldset className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <legend className="mb-3 w-full p-0">
        <span className="mb-1 block text-xs font-medium text-muted">
          {n}. {KIND_LABELS[q.kind]}
        </span>
        <span className="block font-medium whitespace-pre-wrap text-ink" id={`${id}-prompt`}>
          {q.prompt}
        </span>
      </legend>
      {q.kind === "choice" && <div className="grid gap-2 sm:grid-cols-2">{q.options.map((o, i) => radio(String(i), o))}</div>}
      {q.kind === "truefalse" && (
        <>
          <p className="mb-3 rounded-lg bg-canvas px-3 py-2 text-sm whitespace-pre-wrap text-ink">
            <span className="text-muted">Proposed answer: </span>
            {q.shown}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {radio("true", "True")}
            {radio("false", "False")}
          </div>
        </>
      )}
      {q.kind === "written" && (
        <>
          <label htmlFor={`${id}-input`} className="sr-only">
            Answer to question {n}
          </label>
          <input
            id={`${id}-input`}
            name={name}
            type="text"
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            onKeyDown={(e) => {
              // Enter moves on to the next question instead of handing in the whole exam.
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              const here = e.currentTarget.closest("fieldset");
              let next = here?.nextElementSibling;
              while (next && next.tagName !== "FIELDSET") next = next.nextElementSibling;
              next?.querySelector<HTMLInputElement>("input")?.focus();
            }}
            placeholder="Type your answer"
            className="min-h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-base text-ink"
          />
        </>
      )}
    </fieldset>
  );
}
