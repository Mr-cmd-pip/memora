"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Info, Plus, RefreshCw, Save, Sparkles, Trash2 } from "lucide-react";
import { generateFlashcards, regenerateFlashcard, saveGeneratedCards } from "@/actions/ai";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Field, FormError, Input, Textarea, inputClass } from "@/components/ui/field";
import { CategorySelect } from "@/components/ui/category-select";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { cn, pluralize } from "@/lib/utils";
import { AiProviderNotice, ModePicker, type AiMode } from "./mode-picker";
import { PageRange, defaultRange, rangeChars, type Range, type SourceInfo } from "./page-range";
import { Elapsed } from "@/components/ui/elapsed";

type Difficulty = "easy" | "medium" | "hard";
type Draft = { key: number; question: string; answer: string; difficulty?: string; topic?: string; source?: string; busy?: boolean };
type DeckOption = { id: string; title: string; visibility: string; cardCount: number };

const COUNTS = [5, 10, 15, 20, 25, 30];
const LEVELS: { value: Difficulty; label: string; hint: string }[] = [
  { value: "easy", label: "Easy", hint: "Facts, terms and definitions" },
  { value: "medium", label: "Medium", hint: "Understanding and relationships" },
  { value: "hard", label: "Hard", hint: "Application and reasoning" },
];

export function CardGenerator({
  source,
  decks,
  maxChars,
  remaining,
  selection,
}: {
  source: SourceInfo;
  /** Set when generating from text selected in a note. */
  selection?: { from: number; to: number; hash: string; chars: number; preview: string } | null;
  decks: DeckOption[];
  maxChars: number;
  remaining: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [mode, setMode] = useState<AiMode>("balanced");
  const [range, setRange] = useState<Range | null>(source.pageChars ? defaultRange(source.pageChars, maxChars) : null);
  // Settings the current preview was generated with (regenerating one card reuses them).
  const used = useRef<{ difficulty: Difficulty; range: Range | null; mode: AiMode }>({ difficulty, range, mode });

  const [cards, setCards] = useState<Draft[]>([]);
  const [note, setNote] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const nextKey = useRef(1);

  const [target, setTarget] = useState<"new" | "existing">("new");
  const [deckTitle, setDeckTitle] = useState(`${source.title.replace(/\.(pdf|txt)$/i, "")} flashcards`.slice(0, 120));
  const [subject, setSubject] = useState(source.subject);
  const [category, setCategory] = useState("");
  const [deckId, setDeckId] = useState(decks[0]?.id ?? "");
  const [confirmPublic, setConfirmPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const chars = selection ? selection.chars : rangeChars(source, range);
  const tooLong = chars > maxChars;
  const chosenDeck = decks.find((d) => d.id === deckId);
  const busy = generating || cards.some((c) => c.busy);

  const sel = selection ? { selection: { from: selection.from, to: selection.to, hash: selection.hash } } : {};
  const rangeArgs = (r: Range | null) => ({ ...sel, ...(r ? { pageFrom: r.from, pageTo: r.to } : {}) });

  async function generate(append: boolean) {
    if (generating) return;
    if (!append && cards.length && !window.confirm("Replace the current cards (including your edits) with a new set?")) return;
    setGenerating(true);
    setError("");
    const res = await generateFlashcards({
      source: source.ref,
      count,
      difficulty,
      mode,
      ...rangeArgs(range),
      avoid: append ? cards.map((c) => c.question) : undefined,
    }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Check your connection." }));
    setGenerating(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    used.current = { difficulty, range, mode };
    const fresh = res.data.cards.map((c) => ({ ...c, key: nextKey.current++ }));
    setCards(append ? [...cards, ...fresh] : fresh);
    const short = res.data.cards.length < res.data.requested;
    setNote(
      [
        short ? `Generated ${res.data.cards.length} of ${res.data.requested} requested cards.` : "",
        res.data.cached ? "Reused your earlier result for this exact material and settings (no AI allowance used)." : "",
        res.data.note,
      ]
        .filter(Boolean)
        .join(" "),
    );
  }

  function update(key: number, patch: Partial<Draft>) {
    setCards((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  async function regenerate(card: Draft) {
    update(card.key, { busy: true });
    const res = await regenerateFlashcard({
      source: source.ref,
      difficulty: used.current.difficulty,
      mode: used.current.mode,
      ...rangeArgs(used.current.range),
      card: { question: card.question, answer: card.answer, source: card.source },
      others: cards.filter((c) => c.key !== card.key).map((c) => c.question),
    }).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    if (!res.ok) {
      update(card.key, { busy: false });
      toast.error(res.error);
      return;
    }
    update(card.key, { ...res.data, busy: false });
  }

  async function save() {
    setSaveError("");
    if (!cards.length) return;
    if (target === "existing" && !chosenDeck) {
      setSaveError("Choose a deck.");
      return;
    }
    setSaving(true);
    const res = await saveGeneratedCards({
      source: source.ref,
      cards: cards.map(({ question, answer, difficulty, topic, source }) => ({ question, answer, difficulty, topic, source })),
      target:
        target === "new"
          ? { kind: "new", title: deckTitle, subject, category }
          : { kind: "existing", deckId, confirmPublic },
    }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Your cards are still here; try again." }));
    if (!res.ok) {
      setSaving(false);
      setSaveError(res.error);
      return;
    }
    const { added, skipped } = res.data;
    toast.success(`Saved ${pluralize(added, "card")}${skipped ? ` (${skipped} duplicate${skipped === 1 ? "" : "s"} skipped)` : ""}`);
    router.push(`/decks/${res.data.deckId}`);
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
        <aside className="space-y-5">
          <Card className="space-y-5 p-5">
            <Field label="Number of cards" htmlFor="gen-count">
              <select
                id="gen-count"
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className={cn(inputClass, "h-10")}
                disabled={generating}
              >
                {COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n} cards
                  </option>
                ))}
              </select>
            </Field>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-ink">Difficulty</legend>
              <div className="grid gap-1.5" role="radiogroup">
                {LEVELS.map((l) => (
                  <label
                    key={l.value}
                    className={cn(
                      "flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm",
                      difficulty === l.value ? "border-accent bg-accent-soft/50" : "border-line hover:bg-canvas",
                    )}
                  >
                    <input
                      type="radio"
                      name="difficulty"
                      value={l.value}
                      checked={difficulty === l.value}
                      onChange={() => setDifficulty(l.value)}
                      disabled={generating}
                      className="mt-0.5 accent-[var(--color-accent)]"
                    />
                    <span>
                      <span className="font-medium">{l.label}</span>
                      <span className="block text-xs text-muted">{l.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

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
            {source.pageChars && range && (
              <PageRange source={source} range={range} onChange={setRange} max={maxChars} disabled={generating} />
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
                limit. Summarize it first, or split it into shorter notes.
              </p>
            )}

            <Button className="w-full" onClick={() => generate(false)} loading={generating} disabled={tooLong || busy}>
              {!generating && <Sparkles className="h-4 w-4" aria-hidden />}
              {generating ? "Generating…" : cards.length ? "Generate a new set" : "Generate flashcards"}
            </Button>
            <p className="text-xs text-muted">{remaining} AI requests left this hour.</p>
            <AiProviderNotice />
          </Card>
        </aside>

        <section className="min-w-0 space-y-4" aria-labelledby="preview-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="preview-heading" className="text-lg font-semibold">
              Preview {cards.length > 0 && <span className="ml-1 text-base font-normal text-muted">{pluralize(cards.length, "card")}</span>}
            </h2>
            {cards.length > 0 && (
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setCards([...cards, { key: nextKey.current++, question: "", answer: "" }])}
                  disabled={busy}
                >
                  <Plus className="h-4 w-4" aria-hidden /> Add card
                </Button>
                <Button variant="secondary" size="sm" onClick={() => generate(true)} disabled={busy || tooLong}>
                  <Sparkles className="h-4 w-4" aria-hidden /> Generate more
                </Button>
              </div>
            )}
          </div>

          <FormError message={error} />
          {note && (
            <p className="flex items-start gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-soft" role="status">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden /> {note}
            </p>
          )}

          {generating && cards.length === 0 && (
            <Card className="flex flex-col items-center gap-3 p-10 text-center" role="status">
              <Spinner className="h-6 w-6" />
              <p className="font-medium">Reading your material and writing cards…</p>
              <p className="text-sm text-muted">This can take up to a minute or two for long material.</p>
              <Elapsed className="text-xs text-muted tabular-nums" />
            </Card>
          )}

          {!generating && cards.length === 0 && !error && (
            <div className="rounded-xl border border-dashed border-line bg-surface/60 px-6 py-14 text-center">
              <Sparkles className="mx-auto mb-3 h-6 w-6 text-accent" aria-hidden />
              <p className="font-medium">Choose your options and generate</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
                You&apos;ll be able to edit, remove or regenerate each card before saving it to a deck.
              </p>
            </div>
          )}

          <ol className="space-y-3">
            {cards.map((c, i) => (
              <li key={c.key}>
                <Card className={cn("p-4", c.busy && "opacity-60")} aria-busy={c.busy || undefined}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-semibold text-muted">
                      Card {i + 1}
                      {c.topic && <Badge>{c.topic}</Badge>}
                      {c.difficulty && <Badge tone="accent">{c.difficulty}</Badge>}
                    </span>
                    <div className="flex gap-1">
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
                        onChange={(e) => update(c.key, { question: e.target.value })}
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
                        onChange={(e) => update(c.key, { answer: e.target.value })}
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
              <h2 className="text-lg font-semibold">Save approved cards</h2>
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
                          {d.title} ({pluralize(d.cardCount, "card")}{d.visibility === "PUBLIC" ? ", public" : ""})
                        </option>
                      ))}
                    </select>
                  </Field>
                  {chosenDeck?.visibility === "PUBLIC" && (
                    <div className="rounded-lg border border-warning-line bg-warning-soft p-3 text-sm text-warning-ink" role="alert">
                      <p className="flex items-start gap-2 font-medium">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        This deck is public. Cards you add will be visible to everyone right away.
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
                  disabled={busy || (target === "existing" && chosenDeck?.visibility === "PUBLIC" && !confirmPublic)}
                >
                  {!saving && <Save className="h-4 w-4" aria-hidden />} Save {pluralize(cards.length, "card")}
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
