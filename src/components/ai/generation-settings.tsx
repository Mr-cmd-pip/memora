"use client";

import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import { Field, Textarea, inputClass } from "@/components/ui/field";
import { SegmentedControl } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";
import {
  ANSWER_LENGTH_LABELS,
  ANSWER_LENGTHS,
  LANGUAGES,
  MAX_OBJECTIVES_CHARS,
  MAX_TOPIC_CHARS,
  MAX_TOPICS,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  cleanSetting,
  type GenerationOptions,
} from "@/lib/ai/options";

export type Difficulty = "easy" | "medium" | "hard";

const LEVELS: { value: Difficulty; label: string; hint: string }[] = [
  { value: "easy", label: "Easy", hint: "Facts, terms and definitions." },
  { value: "medium", label: "Medium", hint: "Understanding and relationships." },
  { value: "hard", label: "Hard", hint: "Application and reasoning." },
];

const LENGTH_HINTS = {
  brief: "A word or short phrase where that's enough.",
  short: "One or two sentences.",
  detailed: "A fuller explanation, three to five sentences.",
} as const;

/** Card count, difficulty, question type, answer length and language: the settings most people change. */
export function BasicSettings({
  count,
  counts,
  onCount,
  difficulty,
  onDifficulty,
  options,
  onOptions,
}: {
  count: number;
  counts: number[];
  onCount: (n: number) => void;
  difficulty: Difficulty;
  onDifficulty: (d: Difficulty) => void;
  options: GenerationOptions;
  onOptions: (o: GenerationOptions) => void;
}) {
  const id = useId();
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cards" htmlFor={`${id}-count`}>
          <select id={`${id}-count`} value={count} onChange={(e) => onCount(Number(e.target.value))} className={cn(inputClass, "h-10")}>
            {counts.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Question type" htmlFor={`${id}-type`}>
          <select
            id={`${id}-type`}
            value={options.questionType}
            onChange={(e) => onOptions({ ...options, questionType: e.target.value as GenerationOptions["questionType"] })}
            className={cn(inputClass, "h-10")}
            aria-describedby={`${id}-type-hint`}
          >
            {QUESTION_TYPES.map((t) => (
              <option key={t} value={t}>
                {QUESTION_TYPE_LABELS[t].label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p id={`${id}-type-hint`} className="-mt-3 text-xs text-muted">
        {QUESTION_TYPE_LABELS[options.questionType].hint}.
      </p>

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink" id={`${id}-diff`}>Difficulty</p>
        <SegmentedControl
          name={`${id}-difficulty`}
          legend="Difficulty"
          options={LEVELS.map((l) => ({ value: l.value, label: l.label }))}
          value={difficulty}
          onChange={onDifficulty}
          className="grid w-full grid-cols-3"
        />
        <p className="mt-1.5 text-xs text-muted">{LEVELS.find((l) => l.value === difficulty)!.hint}</p>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink">Answer length</p>
        <SegmentedControl
          name={`${id}-length`}
          legend="Answer length"
          options={ANSWER_LENGTHS.map((l) => ({ value: l, label: ANSWER_LENGTH_LABELS[l] }))}
          value={options.answerLength}
          onChange={(answerLength) => onOptions({ ...options, answerLength })}
          className="grid w-full grid-cols-3"
        />
        <p className="mt-1.5 text-xs text-muted">{LENGTH_HINTS[options.answerLength]}</p>
      </div>

      <Field label="Language" htmlFor={`${id}-lang`}>
        <select
          id={`${id}-lang`}
          value={options.language}
          onChange={(e) => onOptions({ ...options, language: e.target.value as GenerationOptions["language"] })}
          className={cn(inputClass, "h-10")}
        >
          {LANGUAGES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}

/** Optional focus: topics (with suggestions from the material's headings) and learning objectives. */
export function FocusSettings({
  options,
  onOptions,
  suggestions,
}: {
  options: GenerationOptions;
  onOptions: (o: GenerationOptions) => void;
  suggestions: string[];
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const chosen = new Set(options.topics.map((t) => t.toLowerCase()));
  const full = options.topics.length >= MAX_TOPICS;
  const add = (t: string) => {
    const clean = cleanSetting(t, MAX_TOPIC_CHARS);
    if (!clean || chosen.has(clean.toLowerCase()) || full) return;
    onOptions({ ...options, topics: [...options.topics, clean] });
  };
  const remove = (t: string) => onOptions({ ...options, topics: options.topics.filter((x) => x !== t) });
  const open = suggestions.filter((s) => !chosen.has(s.toLowerCase()));

  return (
    <details className="group rounded-lg border border-line" open={options.topics.length > 0 || !!options.objectives || undefined}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-canvas [&::-webkit-details-marker]:hidden">
        <span>
          Focus <span className="font-normal text-muted">(optional)</span>
        </span>
        <span className="text-xs font-normal text-muted">
          {options.topics.length ? `${options.topics.length} topic${options.topics.length === 1 ? "" : "s"}` : "Topics, objectives"}
        </span>
      </summary>
      <div className="space-y-4 border-t border-line px-3 pt-3 pb-3.5">
        <div>
          <label htmlFor={`${id}-topic`} className="mb-1.5 block text-sm font-medium text-ink">
            Topics
          </label>
          {options.topics.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Chosen topics">
              {options.topics.map((t) => (
                <li key={t}>
                  <button
                    type="button"
                    onClick={() => remove(t)}
                    className="inline-flex max-w-full items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent-soft/70"
                    aria-label={`Remove topic ${t}`}
                  >
                    <span className="truncate">{t}</span>
                    <X className="h-3 w-3 shrink-0" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add(draft);
              setDraft("");
            }}
          >
            <input
              id={`${id}-topic`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_TOPIC_CHARS}
              placeholder={full ? `Up to ${MAX_TOPICS} topics` : "e.g. Krebs cycle"}
              disabled={full}
              className={cn(inputClass, "h-9 min-w-0 flex-1")}
            />
            <button
              type="submit"
              disabled={full || !draft.trim()}
              className="touch-target inline-flex h-9 shrink-0 items-center rounded-lg border border-line px-2.5 text-sm hover:bg-canvas disabled:opacity-50"
              aria-label="Add topic"
            >
              <Plus className="h-4 w-4" aria-hidden />
            </button>
          </form>
          {open.length > 0 && !full && (
            <div className="mt-2">
              <p className="mb-1 text-xs text-muted">From the material:</p>
              <ul className="flex flex-wrap gap-1.5">
                {open.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => add(s)}
                      className="inline-flex max-w-[16rem] items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs text-ink-soft hover:border-accent hover:text-accent"
                    >
                      <Plus className="h-3 w-3 shrink-0" aria-hidden />
                      <span className="truncate">{s}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-1.5 text-xs text-muted">Cards concentrate on these topics. Leave empty to cover everything.</p>
        </div>

        <Field label="Learning objectives" htmlFor={`${id}-objectives`}>
          <Textarea
            id={`${id}-objectives`}
            value={options.objectives}
            onChange={(e) => onOptions({ ...options, objectives: e.target.value })}
            maxLength={MAX_OBJECTIVES_CHARS}
            rows={3}
            placeholder="e.g. Explain how ATP is produced and compare aerobic and anaerobic respiration."
          />
        </Field>
      </div>
    </details>
  );
}
