"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, Check, Cloud, Trash2 } from "lucide-react";
import { deleteNote, saveNote } from "@/actions/notes";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Badge } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { MarkdownEditor } from "./markdown-editor";
import { TagInput } from "./tag-input";
import { CategorySelect } from "@/components/ui/category-select";
import { timeAgo } from "@/lib/utils";

export type NoteFormValues = {
  title: string;
  description: string;
  subject: string;
  category: string;
  content: string;
  tags: string[];
};

type Status = "idle" | "dirty" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY = 900;

const empty: NoteFormValues = { title: "", description: "", subject: "", category: "", content: "", tags: [] };

function isBlank(v: NoteFormValues) {
  return (
    !v.title.trim() && !v.description.trim() && !v.subject.trim() && !v.category && !v.content.trim() && v.tags.length === 0
  );
}

export function NoteEditor({
  note,
  subjects,
}: {
  note?: { id: string; isDraft: boolean; updatedAt: string } & NoteFormValues;
  subjects: string[];
}) {
  const router = useRouter();
  const toast = useToast();

  const [form, setForm] = useState<NoteFormValues>(note ?? empty);
  const [status, setStatus] = useState<Status>(note ? "saved" : "idle");
  const [savedAt, setSavedAt] = useState<string | null>(note?.updatedAt ?? null);
  const [isDraft, setIsDraft] = useState(note?.isDraft ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [publishing, setPublishing] = useState(false);

  const [savedId, setSavedId] = useState<string | null>(note?.id ?? null);
  const noteId = useRef<string | null>(note?.id ?? null);
  const latest = useRef(form);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Saves run one after another so the first save can't create two notes.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  const runSave = useCallback(async (publish: boolean): Promise<boolean> => {
    if (!dirty.current && !publish) return true;
    if (!noteId.current && !publish && isBlank(latest.current)) {
      dirty.current = false;
      setStatus("idle");
      return true;
    }
    dirty.current = false;
    setStatus("saving");
    const snapshot = latest.current;
    try {
      const res = await saveNote(noteId.current, snapshot, publish);
      if (!res.ok) {
        dirty.current = true;
        setStatus("error");
        setErrors(res.fieldErrors ?? {});
        if (publish) toast.error(res.error);
        return false;
      }
      setErrors({});
      setIsDraft(res.data.isDraft);
      setSavedAt(res.data.updatedAt);
      if (!noteId.current) {
        noteId.current = res.data.id;
        setSavedId(res.data.id);
        // Update the URL without remounting the editor (keeps focus and cursor).
        window.history.replaceState(null, "", `/notes/${res.data.id}/edit`);
      }
      setStatus(dirty.current ? "dirty" : "saved");
      return true;
    } catch {
      dirty.current = true;
      setStatus("error");
      if (publish) toast.error("Could not save. Check your connection and try again.");
      return false;
    }
  }, [toast]);

  const flush = useCallback(
    (publish = false) => {
      clearTimeout(timer.current);
      const next = queue.current.then(() => runSave(publish));
      queue.current = next.catch(() => false);
      return next;
    },
    [runSave],
  );

  function update(patch: Partial<NoteFormValues>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setForm(next);
    dirty.current = true;
    setStatus("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY);
  }

  // Warn before closing the tab with unsaved changes; save pending edits when leaving the page in-app.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (dirty.current) void flush();
    };
  }, [flush]);

  // Ctrl/Cmd+S saves immediately.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flush();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flush]);

  async function publish() {
    setPublishing(true);
    const ok = await flush(true);
    setPublishing(false);
    if (ok && noteId.current) {
      toast.success(note && !note.isDraft ? "Note updated" : "Note saved");
      router.push(`/notes/${noteId.current}`);
    }
  }

  async function remove() {
    clearTimeout(timer.current);
    dirty.current = false;
    await queue.current; // let any in-flight save finish first
    if (!noteId.current) {
      router.push("/notes");
      return;
    }
    const res = await deleteNote(noteId.current);
    if (res.ok) {
      toast.success("Note deleted");
      router.push("/notes");
    } else {
      toast.error(res.error);
    }
  }

  return (
    <div className="animate-fade-up">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={savedId && !isDraft ? `/notes/${savedId}` : "/notes"}
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> {savedId && !isDraft ? "Back to note" : "All notes"}
        </Link>
        <div className="flex items-center gap-3">
          <SaveStatus status={status} savedAt={savedAt} onRetry={() => void flush()} />
          {isDraft && <Badge tone="warning">Draft</Badge>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-4">
          <div>
            <label htmlFor="note-title" className="sr-only">Title</label>
            <input
              id="note-title"
              value={form.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="Untitled note"
              maxLength={200}
              autoFocus={!note}
              aria-invalid={!!errors.title}
              className="-mx-2 w-[calc(100%+1rem)] rounded-lg bg-transparent px-2 text-3xl font-semibold tracking-tight text-ink outline-none placeholder:text-stone-300 focus-visible:ring-3 focus-visible:ring-accent/15"
            />
            {errors.title && <p className="mt-1 text-sm text-red-600">{errors.title}</p>}
          </div>
          <MarkdownEditor id="note-content" value={form.content} onChange={(content) => update({ content })} />
          {errors.content && <p className="text-sm text-red-600">{errors.content}</p>}
        </div>

        <aside className="space-y-5 lg:pt-14">
          <Field label="Description" htmlFor="note-description" error={errors.description}>
            <Textarea
              id="note-description"
              value={form.description}
              onChange={(e) => update({ description: e.target.value })}
              placeholder="A short summary"
              maxLength={500}
              rows={3}
            />
          </Field>
          <Field label="Subject" htmlFor="note-subject" error={errors.subject} hint="Notes are grouped by subject.">
            <Input
              id="note-subject"
              value={form.subject}
              onChange={(e) => update({ subject: e.target.value })}
              placeholder="e.g. Biology"
              list="subject-options"
              maxLength={60}
              autoComplete="off"
            />
            <datalist id="subject-options">
              {subjects.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <Field label="Category" htmlFor="note-category" error={errors.category} hint="Helps others find it on Explore.">
            <CategorySelect id="note-category" value={form.category} onChange={(category) => update({ category })} />
          </Field>
          <Field label="Tags" htmlFor="note-tags" error={errors.tags}>
            <TagInput id="note-tags" value={form.tags} onChange={(tags) => update({ tags })} />
          </Field>

          <div className="flex flex-col gap-2 border-t border-line pt-5">
            <Button onClick={publish} loading={publishing}>
              <Check className="h-4 w-4" aria-hidden />
              {isDraft ? "Save note" : "Done"}
            </Button>
            {(savedId || !isBlank(form)) && (
              <ConfirmButton
                variant="ghost"
                className="text-red-600 hover:bg-red-50"
                title={savedId ? "Delete this note?" : "Discard this note?"}
                description={
                  savedId ? "This permanently deletes the note. This can't be undone." : "Your changes will be lost."
                }
                confirmLabel={savedId ? "Delete" : "Discard"}
                onConfirm={remove}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                {savedId ? "Delete note" : "Discard"}
              </ConfirmButton>
            )}
            <p className="text-xs text-muted">Changes save automatically as you type. Press ⌘/Ctrl+S to save now.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function SaveStatus({ status, savedAt, onRetry }: { status: Status; savedAt: string | null; onRetry: () => void }) {
  if (status === "idle") return null;
  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-red-600" role="status">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden /> Couldn&apos;t save
        <button onClick={onRetry} className="font-medium underline">Retry</button>
      </span>
    );
  }
  const text =
    status === "saving" ? "Saving…" : status === "dirty" ? "Unsaved changes" : `Saved ${savedAt ? timeAgo(savedAt) : ""}`;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted" role="status" aria-live="polite">
      <Cloud className="h-3.5 w-3.5" aria-hidden /> {text}
    </span>
  );
}
