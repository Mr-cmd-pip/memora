"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, CheckCheck, Info, Plus, RefreshCw, Save, ShieldAlert, Sparkles, Square, Trash2 } from "lucide-react";
import { generateFlashcards, planFlashcards, regenerateFlashcard, saveGeneratedCards, type GenerationPlan } from "@/actions/ai";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Field, FormError, Input, Textarea, inputClass } from "@/components/ui/field";
import { CategorySelect } from "@/components/ui/category-select";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { cn, pluralize } from "@/lib/utils";
import { DEFAULT_OPTIONS, type GenerationOptions } from "@/lib/ai/options";
import { MAX_CARDS_PER_RUN, PROMPT_OVERHEAD_TOKENS, estimateOutputTokens, estimateParts, estimateTokens } from "@/lib/ai/budget";
import { baseTitle } from "@/lib/document-formats";
import { AiProviderNotice, ModePicker, type AiMode } from "./mode-picker";
import { PageRange, defaultRange, rangeChars, type Range, type SourceInfo } from "./page-range";
import { BasicSettings, FocusSettings, type Difficulty } from "./generation-settings";
import { Elapsed } from "@/components/ui/elapsed";

type Draft = {
  key: number;
  question: string;
  answer: string;
  difficulty?: string;
  topic?: string;
  source?: string;
  /** Which part of the material the card came from (for regenerating it). */
  part: number;
  approved: boolean;
  busy?: boolean;
};
type DeckOption = { id: string; title: string; visibility: string; cardCount: number };
/** Settings a run was made with (regenerating one card reuses them). */
type Used = { difficulty: Difficulty; range: Range | null; mode: AiMode; options: GenerationOptions; count: number };
type Run = { plan: GenerationPlan; settings: Used; append: boolean; next: number };
type Progress = { done: number; total: number; label: string };

const BASE_COUNTS = [5, 10, 15, 20, 25, 30];
const MULTI_COUNTS = [40, 50, 60];

const fmt = (n: number) => n.toLocaleString("en-US");

export function CardGenerator({
  source,
  decks,
  maxChars,
  remaining,
  thenStudy,
  selection,
}: {
  source: SourceInfo;
  /** Set when generating from text selected in a note. */
  selection?: { from: number; to: number; hash: string; chars: number; preview: string } | null;
  decks: DeckOption[];
  /** Most material one run can cover (it is split into parts). */
  maxChars: number;
  remaining: number;
  /** After saving, open the deck in this quiz mode instead of its page (set when the student asked for a quiz). */
  thenStudy?: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [options, setOptions] = useState<GenerationOptions>(DEFAULT_OPTIONS);
  const [mode, setMode] = useState<AiMode>("balanced");
  const [range, setRange] = useState<Range | null>(source.pageChars ? defaultRange(source.pageChars, maxChars) : null);
  const used = useRef<Used>({ difficulty, range, mode, options, count });

  const [cards, setCards] = useState<Draft[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [planning, setPlanning] = useState(false);
  const [pending, setPending] = useState<Run | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [resume, setResume] = useState<Run | null>(null);
  const [error, setError] = useState("");
  const cancelled = useRef(false);
  const preview = useRef<HTMLElement>(null);
  /** On wide screens the preview sits beside a long settings column: bring it into view. */
  const showPreview = () => {
    const el = preview.current;
    if (el && el.getBoundingClientRect().top < 0) {
      el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  };
  const nextKey = useRef(1);

  const [target, setTarget] = useState<"new" | "existing">("new");
  const [deckTitle, setDeckTitle] = useState(`${baseTitle(source.title)} flashcards`.slice(0, 120));
  const [subject, setSubject] = useState(source.subject);
  const [category, setCategory] = useState("");
  const [deckId, setDeckId] = useState(decks[0]?.id ?? "");
  const [confirmPublic, setConfirmPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const chars = selection ? selection.chars : rangeChars(source, range);
  const tooLong = chars > maxChars;
  const parts = estimateParts(chars);
  const counts = parts > 1 ? [...BASE_COUNTS, ...MULTI_COUNTS] : BASE_COUNTS;
  const effectiveCount = Math.min(count, parts > 1 ? MAX_CARDS_PER_RUN : 30);
  const tokens = estimateTokens(chars) + parts * PROMPT_OVERHEAD_TOKENS + estimateOutputTokens(effectiveCount, options.answerLength);
  const generating = planning || progress !== null;
  const chosenDeck = decks.find((d) => d.id === deckId);
  const busy = generating || cards.some((c) => c.busy);
  const approved = cards.filter((c) => c.approved);

  const sel = selection ? { selection: { from: selection.from, to: selection.to, hash: selection.hash } } : {};
  const rangeArgs = (r: Range | null) => ({ ...sel, ...(r ? { pageFrom: r.from, pageTo: r.to } : {}) });
  const runArgs = (u: Used) => ({ source: source.ref, count: u.count, difficulty: u.difficulty, mode: u.mode, options: u.options, ...rangeArgs(u.range) });

  /** Step 1: ask the server how the run will be split and what it costs. Nothing is sent to the AI. */
  async function start(append: boolean) {
    if (generating) return;
    if (!append && cards.length && !window.confirm("Replace the current cards (including your edits) with a new set?")) return;
    setError("");
    setResume(null);
    setPending(null);
    const settings: Used = { difficulty, range, mode, options, count: effectiveCount };
    setPlanning(true);
    const res = await planFlashcards(runArgs(settings)).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Check your connection." }));
    setPlanning(false);
    if (!res.ok) return setError(res.error);
    const run: Run = { plan: res.data, settings, append, next: 0 };
    // Big or unusual runs are shown first; everything else starts straight away.
    if (res.data.confirm || res.data.injection.length) setPending(run);
    else void execute(run);
    requestAnimationFrame(showPreview);
  }

  /** Step 2: generate each part in turn, keeping cards from finished parts if a later one fails. */
  async function execute(run: Run) {
    setPending(null);
    setResume(null);
    setError("");
    cancelled.current = false;
    const { plan, settings, append } = run;
    const todo = plan.parts.map((p, i) => ({ ...p, i })).filter((p) => p.cards > 0);
    let current = append || run.next > 0 ? cards : [];
    if (!append && run.next === 0) {
      setCards([]);
      setNotes([]);
    }
    used.current = settings;
    const found: string[] = [];
    let cachedParts = 0;
    let made = 0;
    let requested = 0;
    for (const [n, p] of todo.entries()) {
      if (p.i < run.next) continue;
      if (cancelled.current) {
        setResume({ ...run, next: p.i });
        found.push("Stopped. The cards made so far are below.");
        break;
      }
      setProgress({ done: n, total: todo.length, label: p.label });
      const res = await generateFlashcards({
        ...runArgs(settings),
        part: p.i,
        existing: current.map((c) => c.question),
        avoid: append ? current.filter((c) => c.part === p.i).map((c) => c.question) : undefined,
      }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Check your connection." }));
      if (!res.ok) {
        setError(todo.length > 1 ? `Part ${n + 1} of ${todo.length} (${p.label}) failed: ${res.error}${current.length ? " The cards made so far are kept." : ""}` : res.error);
        setResume({ ...run, append: true, next: p.i });
        break;
      }
      const fresh = res.data.cards.map((c) => ({ ...c, key: nextKey.current++, part: p.i, approved: false }));
      current = [...current, ...fresh];
      setCards(current);
      made += fresh.length;
      requested += res.data.requested;
      if (res.data.cached) cachedParts++;
      if (res.data.note) found.push(res.data.note);
    }
    setProgress(null);
    const summary = [
      requested && made < requested ? `Generated ${made} of ${requested} requested cards.` : "",
      cachedParts ? `${cachedParts === todo.length ? "Reused" : `${cachedParts} of ${todo.length} parts reused`} your earlier result for this exact material and settings, so no AI allowance was used${cachedParts === todo.length ? "" : " for them"}.` : "",
      plan.removedChars > 200 ? `Left out ${fmt(plan.removedChars)} characters of repeated headers, footers and duplicate paragraphs.` : "",
      ...found,
    ].filter(Boolean);
    setNotes(summary);
  }

  function update(key: number, patch: Partial<Draft>) {
    setCards((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  async function regenerate(card: Draft) {
    update(card.key, { busy: true });
    const u = used.current;
    const res = await regenerateFlashcard({
      source: source.ref,
      difficulty: u.difficulty,
      mode: u.mode,
      options: u.options,
      part: card.part,
      ...rangeArgs(u.range),
      card: { question: card.question, answer: card.answer, source: card.source },
      others: cards.filter((c) => c.key !== card.key).map((c) => c.question),
    }).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    if (!res.ok) {
      update(card.key, { busy: false });
      toast.error(res.error);
      return;
    }
    update(card.key, { ...res.data, busy: false, approved: false });
  }

  async function save() {
    setSaveError("");
    if (!approved.length) return setSaveError("Approve at least one card to save.");
    if (target === "existing" && !chosenDeck) return setSaveError("Choose a deck.");
    setSaving(true);
    const res = await saveGeneratedCards({
      source: source.ref,
      cards: approved.map(({ question, answer, difficulty, topic, source }) => ({ question, answer, difficulty, topic, source })),
      target: target === "new" ? { kind: "new", title: deckTitle, subject, category } : { kind: "existing", deckId, confirmPublic },
    }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Your cards are still here; try again." }));
    if (!res.ok) {
      setSaving(false);
      setSaveError(res.error);
      return;
    }
    const { added, skipped } = res.data;
    toast.success(`Saved ${pluralize(added, "card")}${skipped ? ` (${skipped} duplicate${skipped === 1 ? "" : "s"} skipped)` : ""}`);
    router.push(thenStudy ? `/decks/${res.data.deckId}/study?mode=${thenStudy}` : `/decks/${res.data.deckId}`);
  }

  return (
    <div className="animate-fade-up">
      <Link href={source.href} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {source.title}
      </Link>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">Generate flashcards</h1>
        <p className="mt-1 text-sm text-muted">
          From {selection ? "the text you selected in " : ""}
          <span className="font-medium text-ink">{source.title}</span>
          {source.foreign && " (a community note; it stays unchanged)"}. Review every card before saving. Nothing is
          saved or published automatically.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <aside aria-label="Generation settings" className="space-y-5">
          <Card className="p-5">
            <fieldset disabled={generating} className="min-w-0 space-y-5">
              <legend className="sr-only">Generation settings</legend>
              <BasicSettings
                count={effectiveCount}
                counts={counts}
                onCount={setCount}
                difficulty={difficulty}
                onDifficulty={setDifficulty}
                options={options}
                onOptions={setOptions}
              />
              {source.pageChars && range && <PageRange source={source} range={range} onChange={setRange} max={maxChars} split />}
              <FocusSettings options={options} onOptions={setOptions} suggestions={source.topics} />
              <ModePicker value={mode} onChange={setMode} disabled={generating} />

              {selection && (
                <figure className="rounded-lg border border-line bg-sunken/50 p-3 text-sm">
                  <figcaption className="mb-1 text-xs font-medium text-muted">
                    Selected text · {selection.chars.toLocaleString("en-US")} characters
                  </figcaption>
                  <blockquote className="line-clamp-6 whitespace-pre-line text-ink-soft">{selection.preview}</blockquote>
                  <Link href={source.href.replace(/^\/notes\/([^/]+)$/, "/notes/$1/edit")} className="mt-2 inline-block text-xs font-medium text-accent hover:underline">
                    Change selection
                  </Link>
                </figure>
              )}
              {!source.pageChars && tooLong && selection && (
                <p className="text-sm text-danger">
                  The selection is {chars.toLocaleString("en-US")} characters, over the {maxChars.toLocaleString("en-US")}{" "}
                  limit. Select less text.
                </p>
              )}
              {!source.pageChars && tooLong && !selection && (
                <p className="text-sm text-danger">
                  This material is {chars.toLocaleString("en-US")} characters, over the {maxChars.toLocaleString("en-US")}{" "}
                  limit for one run. Summarize it first, or split it into shorter notes.
                </p>
              )}
            </fieldset>

            <div className="mt-5 space-y-3">
              <Button className="w-full" onClick={() => start(false)} loading={generating} disabled={tooLong || busy}>
                {!generating && <Sparkles className="h-4 w-4" aria-hidden />}
                {generating ? "Generating…" : cards.length ? "Generate a new set" : "Generate flashcards"}
              </Button>
              <p className="text-xs text-muted" aria-live="polite">
                About {fmt(tokens)} tokens in {pluralize(parts, "request")}. {remaining} AI requests left this hour.
              </p>
              <AiProviderNotice />
            </div>
          </Card>
        </aside>

        <section ref={preview} className="min-w-0 scroll-mt-6 space-y-4" aria-labelledby="preview-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="preview-heading" className="text-lg font-semibold">
              Preview {cards.length > 0 && <span className="ml-1 text-base font-normal text-muted">{pluralize(cards.length, "card")}</span>}
            </h2>
            {cards.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setCards(cards.map((c) => ({ ...c, approved: approved.length < cards.length })))}
                  disabled={busy}
                >
                  <CheckCheck className="h-4 w-4" aria-hidden /> {approved.length < cards.length ? "Approve all" : "Unapprove all"}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setCards([...cards, { key: nextKey.current++, question: "", answer: "", part: 0, approved: false }])}
                  disabled={busy}
                >
                  <Plus className="h-4 w-4" aria-hidden /> Add card
                </Button>
                <Button variant="secondary" size="sm" onClick={() => start(true)} disabled={busy || tooLong}>
                  <Sparkles className="h-4 w-4" aria-hidden /> Generate more
                </Button>
              </div>
            )}
          </div>

          <FormError message={error} />
          {resume && !generating && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => execute(resume)}>
                <RefreshCw className="h-4 w-4" aria-hidden /> Continue with the remaining parts
              </Button>
            </div>
          )}
          {notes.length > 0 && !generating && (
            <div className="flex items-start gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-soft" role="status">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
              <div className="space-y-1">
                {notes.map((n) => (
                  <p key={n}>{n}</p>
                ))}
              </div>
            </div>
          )}

          {pending && <PlanPanel run={pending} onStart={() => execute(pending)} onCancel={() => setPending(null)} />}

          {progress && (
            <Card className={cn("p-5", cards.length === 0 && "py-10")} role="status" aria-live="polite">
              <div className="flex items-center gap-3">
                <Spinner className="h-5 w-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {progress.total > 1 ? `Part ${progress.done + 1} of ${progress.total}` : "Reading your material and writing cards…"}
                  </p>
                  <p className="truncate text-sm text-muted">
                    {progress.total > 1 ? progress.label : "This can take up to a minute or two for long material."}
                  </p>
                </div>
                <Elapsed className="text-xs text-muted tabular-nums" />
              </div>
              {progress.total > 1 && (
                <>
                  <div
                    className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
                    role="progressbar"
                    aria-label="Parts finished"
                    aria-valuemin={0}
                    aria-valuemax={progress.total}
                    aria-valuenow={progress.done}
                  >
                    <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
                  </div>
                  <Button variant="ghost" size="sm" className="mt-2" onClick={() => (cancelled.current = true)}>
                    <Square className="h-3.5 w-3.5" aria-hidden /> Stop after this part
                  </Button>
                </>
              )}
            </Card>
          )}

          {!generating && !pending && cards.length === 0 && !error && (
            <div className="rounded-xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center">
              <Sparkles className="mx-auto mb-3 h-6 w-6 text-accent" aria-hidden />
              <p className="font-medium">Choose your options and generate</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
                You&apos;ll be able to edit, regenerate or remove each card, then approve the ones you want to keep.
              </p>
            </div>
          )}

          <ol className="space-y-3">
            {cards.map((c, i) => (
              <li key={c.key}>
                <Card
                  className={cn("p-4 transition-colors", c.busy && "opacity-60", c.approved && "border-success-line! bg-success-soft!")}
                  aria-busy={c.busy || undefined}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-semibold text-muted">
                      Card {i + 1}
                      {c.topic && <Badge>{c.topic}</Badge>}
                      {c.difficulty && <Badge tone="accent">{c.difficulty}</Badge>}
                    </span>
                    <div className="flex gap-1">
                      <Button
                        variant={c.approved ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() => update(c.key, { approved: !c.approved })}
                        disabled={c.busy || !c.question.trim() || !c.answer.trim()}
                        aria-pressed={c.approved}
                        aria-label={`Approve card ${i + 1}`}
                        className={cn(c.approved && "text-success-ink")}
                      >
                        <Check className="h-4 w-4" aria-hidden />
                        <span className="hidden sm:inline">{c.approved ? "Approved" : "Approve"}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => regenerate(c)}
                        disabled={busy}
                        aria-label={`Regenerate card ${i + 1}`}
                      >
                        {c.busy ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" aria-hidden />}
                        <span className="hidden sm:inline">Regenerate</span>
                      </Button>
                      <Button
                        variant="danger-ghost"
                        size="sm"
                        onClick={() => setCards(cards.filter((x) => x.key !== c.key))}
                        disabled={c.busy}
                        aria-label={`Remove card ${i + 1}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                        <span className="hidden sm:inline">Remove</span>
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`q-${c.key}`} className="mb-1 block text-xs font-medium text-muted">Question</label>
                      <Textarea
                        id={`q-${c.key}`}
                        value={c.question}
                        onChange={(e) => update(c.key, { question: e.target.value, ...(e.target.value.trim() ? {} : { approved: false }) })}
                        maxLength={1000}
                        rows={3}
                        disabled={c.busy}
                        aria-invalid={!c.question.trim() || undefined}
                      />
                    </div>
                    <div>
                      <label htmlFor={`a-${c.key}`} className="mb-1 block text-xs font-medium text-muted">Answer</label>
                      <Textarea
                        id={`a-${c.key}`}
                        value={c.answer}
                        onChange={(e) => update(c.key, { answer: e.target.value, ...(e.target.value.trim() ? {} : { approved: false }) })}
                        maxLength={2000}
                        rows={3}
                        disabled={c.busy}
                        aria-invalid={!c.answer.trim() || undefined}
                      />
                    </div>
                  </div>
                  {c.source && <p className="mt-2 truncate text-xs text-muted">Source: {c.source}</p>}
                </Card>
              </li>
            ))}
          </ol>

          {cards.length > 0 && (
            <Card className="space-y-4 p-5">
              <div>
                <h2 className="text-lg font-semibold">Save approved cards</h2>
                <p className="mt-0.5 text-sm text-muted" aria-live="polite">
                  {approved.length === 0
                    ? "Approve the cards you want to keep. Only approved cards are saved."
                    : `${approved.length} of ${pluralize(cards.length, "card")} approved.${approved.length < cards.length ? " The rest won't be saved." : ""}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Save to">
                {(["new", "existing"] as const).map((t) => (
                  <label
                    key={t}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm",
                      target === t ? "border-accent bg-accent-soft/50" : "border-line",
                      t === "existing" && !decks.length && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <input
                      type="radio"
                      name="target"
                      checked={target === t}
                      onChange={() => setTarget(t)}
                      disabled={t === "existing" && !decks.length}
                      className="accent-[var(--color-accent)]"
                    />
                    {t === "new" ? "New deck" : "Existing deck"}
                  </label>
                ))}
              </div>

              {target === "new" ? (
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Deck title" htmlFor="deck-title" className="sm:col-span-3">
                    <Input id="deck-title" value={deckTitle} onChange={(e) => setDeckTitle(e.target.value)} maxLength={120} />
                  </Field>
                  <Field label="Subject" htmlFor="deck-subject">
                    <Input id="deck-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={60} />
                  </Field>
                  <Field label="Category" htmlFor="deck-category">
                    <CategorySelect id="deck-category" value={category} onChange={setCategory} />
                  </Field>
                  <p className="self-end text-xs text-muted sm:pb-2">New decks are private. You can publish later.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <Field label="Deck" htmlFor="deck-existing">
                    <select
                      id="deck-existing"
                      value={deckId}
                      onChange={(e) => {
                        setDeckId(e.target.value);
                        setConfirmPublic(false);
                      }}
                      className={cn(inputClass, "h-10")}
                    >
                      {decks.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.title} ({pluralize(d.cardCount, "card")}{d.visibility === "PUBLIC" ? ", public" : d.visibility === "UNLISTED" ? ", unlisted" : ""})
                        </option>
                      ))}
                    </select>
                  </Field>
                  {chosenDeck && chosenDeck.visibility !== "PRIVATE" && (
                    <div className="rounded-lg border border-warning-line bg-warning-soft p-3 text-sm text-warning-ink" role="alert">
                      <p className="flex items-start gap-2 font-medium">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        {chosenDeck.visibility === "PUBLIC"
                          ? "This deck is public. Cards you add will be visible to everyone right away."
                          : "This deck is unlisted. Cards you add will be visible right away to anyone with its link."}
                      </p>
                      <label className="mt-2 flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={confirmPublic}
                          onChange={(e) => setConfirmPublic(e.target.checked)}
                          className="accent-amber-600"
                        />
                        I&apos;ve reviewed these cards and want to add them to the public deck
                      </label>
                    </div>
                  )}
                  <p className="text-xs text-muted">Cards that already exist in the deck are skipped.</p>
                </div>
              )}

              <FormError message={saveError} />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  onClick={save}
                  loading={saving}
                  disabled={busy || approved.length === 0 || (target === "existing" && !!chosenDeck && chosenDeck.visibility !== "PRIVATE" && !confirmPublic)}
                >
                  {!saving && <Save className="h-4 w-4" aria-hidden />} Save {pluralize(approved.length, "approved card")}
                </Button>
                <Badge tone="accent">AI-generated, reviewed by you</Badge>
              </div>
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}

/** Shown before a large run, or when the material contains text that addresses an AI. */
function PlanPanel({ run, onStart, onCancel }: { run: Run; onStart: () => void; onCancel: () => void }) {
  const { plan } = run;
  const used = plan.parts.filter((p) => p.cards > 0);
  return (
    <Card className="space-y-4 p-5" role="region" aria-labelledby="plan-heading">
      <div>
        <h3 id="plan-heading" className="font-semibold">
          {plan.requests > 1 ? `This will be sent in ${plan.requests} parts` : "Before generating"}
        </h3>
        <p className="mt-1 text-sm text-muted">
          About {fmt(plan.inputTokens + plan.outputTokens)} tokens ({fmt(plan.inputTokens)} in, {fmt(plan.outputTokens)} out) and{" "}
          {pluralize(plan.requests, "AI request")}. You have {plan.remaining} left this hour. Parts you&apos;ve generated
          before with the same settings are reused for free.
        </p>
      </div>

      {plan.injection.length > 0 && (
        <div className="rounded-lg border border-warning-line bg-warning-soft p-3 text-sm text-warning-ink" role="alert">
          <p className="flex items-start gap-2 font-medium">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            This material contains text that looks like instructions to an AI.
          </p>
          <p className="mt-1">
            It will be treated only as study material and never followed. Check the cards carefully, and only use files from
            sources you trust.
          </p>
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs">
            {plan.injection.map((l) => (
              <li key={l} className="break-words">
                &ldquo;{l}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}

      {used.length > 1 && (
        <ol className="max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line text-sm">
          {used.map((p, i) => (
            <li key={p.label} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 truncate">
                <span className="mr-2 text-muted tabular-nums">{i + 1}.</span>
                {p.label}
              </span>
              <span className="shrink-0 text-xs text-muted tabular-nums">
                {pluralize(p.cards, "card")} · {fmt(p.chars)} chars
              </span>
            </li>
          ))}
        </ol>
      )}
      {plan.parts.length > used.length && (
        <p className="flex items-start gap-2 text-xs text-muted">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          {plan.parts.length - used.length} short part{plan.parts.length - used.length === 1 ? " gets" : "s get"} no cards at this card count. Choose
          more cards to cover everything.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={onStart}>
          <Sparkles className="h-4 w-4" aria-hidden /> Generate {pluralize(used.reduce((n, p) => n + p.cards, 0), "card")}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}
