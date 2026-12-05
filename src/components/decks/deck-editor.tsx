"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { saveDeck } from "@/actions/decks";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormError, Input, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { CategorySelect } from "@/components/ui/category-select";
import { TagInput } from "@/components/notes/tag-input";

type EditableCard = { key: string; id?: string; question: string; answer: string };

export type DeckFormValues = {
  title: string;
  description: string;
  subject: string;
  category: string;
  tags: string[];
  cards: { id: string; question: string; answer: string }[];
};

// Only called from event handlers (client-side), never during render.
let keySeq = 0;
const newKey = () => `new-${++keySeq}`;
const blankCard = (): EditableCard => ({ key: newKey(), question: "", answer: "" });
// The starter cards render on the server too, so their keys (and the label ids built
// from them) must be identical on both sides or hydration fails.
const starterCards = (): EditableCard[] => [
  { key: "starter-1", question: "", answer: "" },
  { key: "starter-2", question: "", answer: "" },
];

export function DeckEditor({
  deckId,
  initial,
  subjects,
}: {
  deckId?: string;
  initial?: DeckFormValues;
  subjects: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const uid = useId();

  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [subject, setSubject] = useState(initial?.subject ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [cards, setCards] = useState<EditableCard[]>(
    initial?.cards.length ? initial.cards.map((c) => ({ ...c, key: c.id })) : starterCards,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const focusKey = useRef<string | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Focus the question field of a newly added card.
  useEffect(() => {
    if (!focusKey.current) return;
    document.getElementById(`${uid}-q-${focusKey.current}`)?.focus();
    focusKey.current = null;
  }, [cards, uid]);

  function touch() {
    setDirty(true);
    setFormError(undefined);
  }

  function updateCard(key: string, patch: Partial<EditableCard>) {
    touch();
    setCards((cs) => cs.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  function addCard(afterIndex?: number) {
    touch();
    const card = blankCard();
    focusKey.current = card.key;
    setCards((cs) => {
      const i = afterIndex === undefined ? cs.length : afterIndex + 1;
      return [...cs.slice(0, i), card, ...cs.slice(i)];
    });
  }

  function duplicateCard(index: number) {
    touch();
    const card = { ...cards[index]!, id: undefined, key: newKey() };
    setCards((cs) => [...cs.slice(0, index + 1), card, ...cs.slice(index + 1)]);
  }

  function removeCard(key: string) {
    touch();
    setCards((cs) => cs.filter((c) => c.key !== key));
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= cards.length || from === to) return;
    touch();
    setCards((cs) => {
      const next = [...cs];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // Ignore completely empty rows instead of failing validation on them.
    const filled = cards.filter((c) => c.question.trim() || c.answer.trim());
    if (filled.length === 0) {
      setFormError("Add at least one card with a question and an answer.");
      return;
    }
    setSaving(true);
    setErrors({});
    try {
      const res = await saveDeck(deckId ?? null, {
        title,
        description,
        subject,
        category,
        tags,
        cards: filled.map((c) => ({ id: c.id, question: c.question, answer: c.answer })),
      });
      if (!res.ok) {
        // Map card indices from the filtered list back to row keys.
        const mapped: Record<string, string> = {};
        for (const [path, msg] of Object.entries(res.fieldErrors ?? {})) {
          const m = path.match(/^cards\.(\d+)\.(question|answer)$/);
          if (m) mapped[`${filled[Number(m[1])]?.key}.${m[2]}`] = msg;
          else mapped[path] = msg;
        }
        setErrors(mapped);
        setFormError(res.error);
        return;
      }
      setDirty(false);
      toast.success(deckId ? "Deck saved" : "Deck created");
      router.push(`/decks/${res.data.id}`);
    } catch {
      setFormError("Could not save the deck. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const filledCount = cards.filter((c) => c.question.trim() && c.answer.trim()).length;

  return (
    <form onSubmit={submit} className="animate-fade-up" noValidate>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={deckId ? `/decks/${deckId}` : "/decks"}
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> {deckId ? "Back to deck" : "All decks"}
        </Link>
        <h1 className="sr-only">{deckId ? "Edit deck" : "New deck"}</h1>
      </div>

      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold">{deckId ? "Edit deck" : "New deck"}</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="Title" htmlFor={`${uid}-title`} error={errors.title} className="sm:col-span-2">
            <Input
              id={`${uid}-title`}
              value={title}
              onChange={(e) => {
                touch();
                setTitle(e.target.value);
              }}
              placeholder="e.g. Cell biology basics"
              maxLength={120}
              aria-invalid={!!errors.title}
              autoFocus={!deckId}
            />
          </Field>
          <Field label="Subject" htmlFor={`${uid}-subject`} error={errors.subject}>
            <Input
              id={`${uid}-subject`}
              value={subject}
              onChange={(e) => {
                touch();
                setSubject(e.target.value);
              }}
              placeholder="e.g. Biology"
              list={`${uid}-subjects`}
              maxLength={60}
              autoComplete="off"
            />
            <datalist id={`${uid}-subjects`}>
              {subjects.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <Field label="Category" htmlFor={`${uid}-category`} error={errors.category}>
            <CategorySelect
              id={`${uid}-category`}
              value={category}
              onChange={(v) => {
                touch();
                setCategory(v);
              }}
            />
          </Field>
          <Field label="Tags" htmlFor={`${uid}-tags`} error={errors.tags}>
            <TagInput
              id={`${uid}-tags`}
              value={tags}
              onChange={(t) => {
                touch();
                setTags(t);
              }}
            />
          </Field>
          <Field label="Description" htmlFor={`${uid}-description`} error={errors.description} className="sm:col-span-2">
            <Input
              id={`${uid}-description`}
              value={description}
              onChange={(e) => {
                touch();
                setDescription(e.target.value);
              }}
              placeholder="What does this deck cover?"
              maxLength={500}
            />
          </Field>
        </div>
      </Card>

      <div className="mt-8 mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Cards</h2>
          <p className="text-sm text-muted">
            {filledCount} of {cards.length} complete. Drag or use the arrows to reorder.
          </p>
        </div>
      </div>

      <ol className="space-y-3">
        {cards.map((card, i) => {
          const qErr = errors[`${card.key}.question`];
          const aErr = errors[`${card.key}.answer`];
          return (
            <li
              key={card.key}
              draggable={dragKey === card.key}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (!dragKey || dragKey === card.key) return;
                e.preventDefault();
                const from = cards.findIndex((c) => c.key === dragKey);
                move(from, i);
              }}
              onDragEnd={() => setDragKey(null)}
              className={cn(
                "rounded-xl border bg-surface shadow-xs transition-shadow",
                dragKey === card.key ? "border-accent opacity-70 shadow-md" : "border-line",
              )}
            >
              <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="hidden cursor-grab touch-none rounded p-1 text-faint hover:bg-sunken hover:text-ink active:cursor-grabbing sm:inline-flex"
                    onPointerDown={() => setDragKey(card.key)}
                    onPointerUp={() => setDragKey(null)}
                    aria-hidden
                    title="Drag to reorder"
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                  <span className="text-sm font-medium text-muted tabular-nums">Card {i + 1}</span>
                </div>
                <div className="flex items-center gap-0.5">
                  <IconButton label={`Move card ${i + 1} up`} onClick={() => move(i, i - 1)} disabled={i === 0}>
                    <ArrowUp className="h-4 w-4" />
                  </IconButton>
                  <IconButton
                    label={`Move card ${i + 1} down`}
                    onClick={() => move(i, i + 1)}
                    disabled={i === cards.length - 1}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={`Duplicate card ${i + 1}`} onClick={() => duplicateCard(i)}>
                    <Copy className="h-4 w-4" />
                  </IconButton>
                  <IconButton
                    label={`Delete card ${i + 1}`}
                    onClick={() => removeCard(card.key)}
                    className="hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
              </div>
              <div className="grid gap-3 p-3 sm:grid-cols-2">
                <Field label="Question" htmlFor={`${uid}-q-${card.key}`} error={qErr}>
                  <Textarea
                    id={`${uid}-q-${card.key}`}
                    value={card.question}
                    onChange={(e) => updateCard(card.key, { question: e.target.value })}
                    placeholder="Front of the card"
                    rows={3}
                    maxLength={2000}
                    aria-invalid={!!qErr}
                  />
                </Field>
                <Field label="Answer" htmlFor={`${uid}-a-${card.key}`} error={aErr}>
                  <Textarea
                    id={`${uid}-a-${card.key}`}
                    value={card.answer}
                    onChange={(e) => updateCard(card.key, { answer: e.target.value })}
                    onKeyDown={(e) => {
                      // Tab out of the last answer adds a new card, for fast entry.
                      if (e.key === "Tab" && !e.shiftKey && i === cards.length - 1 && card.answer.trim()) {
                        e.preventDefault();
                        addCard();
                      }
                    }}
                    placeholder="Back of the card"
                    rows={3}
                    maxLength={5000}
                    aria-invalid={!!aErr}
                  />
                </Field>
              </div>
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        onClick={() => addCard()}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong py-4 text-sm font-medium text-muted transition-colors hover:border-accent hover:bg-accent-soft/50 hover:text-accent"
      >
        <Plus className="h-4 w-4" aria-hidden /> Add card
      </button>

      <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-line bg-canvas px-4 py-3 sm:mx-0 sm:rounded-xl sm:border sm:px-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <FormError message={formError} />
            {!formError && (
              <p className="text-sm text-muted">{dirty ? "You have unsaved changes." : "No changes yet."}</p>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => router.push(deckId ? `/decks/${deckId}` : "/decks")}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {deckId ? "Save changes" : "Create deck"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

function IconButton({
  label,
  className,
  ...rest
}: React.ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "touch-target touch-target-x inline-flex items-center justify-center rounded-md p-1.5 text-muted transition-colors hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-30",
        className,
      )}
      {...rest}
    />
  );
}
