"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, Check, Cloud, CloudOff, Maximize2, Minimize2, Sparkles, Trash2 } from "lucide-react";
import { loadNote, saveNote, trashNote } from "@/actions/notes";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Field, Input, Textarea, inputClass } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { MarkdownEditor, type TextSelection } from "./markdown-editor";
import { TagInput } from "./tag-input";
import { CategorySelect } from "@/components/ui/category-select";
import { buildTree, flatten, type FlatFolder } from "@/lib/folders";
import { TRASH_DAYS } from "@/lib/note-limits";
import { textHash } from "@/lib/note-text";
import { cn, timeAgo } from "@/lib/utils";

export type NoteFormValues = {
  title: string;
  description: string;
  subject: string;
  category: string;
  content: string;
  tags: string[];
  folderId: string | null;
};

type Status = "idle" | "dirty" | "saving" | "saved" | "error" | "offline" | "conflict" | "gone";

const AUTOSAVE_DELAY = 900;
/** Waits between automatic retries after a failed save. */
const RETRY_DELAYS = [2000, 5000, 10000, 30000, 60000];
const BACKUP_THROTTLE = 500;

const empty: NoteFormValues = { title: "", description: "", subject: "", category: "", content: "", tags: [], folderId: null };

function isBlank(v: NoteFormValues) {
  return (
    !v.title.trim() && !v.description.trim() && !v.subject.trim() && !v.category && !v.content.trim() && v.tags.length === 0
  );
}

const same = (a: NoteFormValues, b: NoteFormValues) => JSON.stringify(a) === JSON.stringify(b);

/* ---------------- local backup: unsaved edits survive a crash, a closed tab or a lost connection */

type Backup = { v: NoteFormValues; base: string | null; at: number };
const backupKey = (userId: string, noteId: string | null) => `cardio_note_backup:${userId}:${noteId ?? "new"}`;

function readBackup(key: string): Backup | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const b = JSON.parse(raw) as Backup;
    return b && typeof b.v === "object" && typeof b.v.content === "string" ? { ...b, v: { ...empty, ...b.v } } : null;
  } catch {
    return null;
  }
}
function writeBackup(key: string, b: Backup) {
  try {
    localStorage.setItem(key, JSON.stringify(b));
  } catch {
    // Storage full or blocked: the server save is still the main safety net.
  }
}
function clearBackup(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

export function NoteEditor({
  userId,
  note,
  subjects,
  folders,
  initialFolderId = null,
  notice,
}: {
  userId: string;
  note?: { id: string; isDraft: boolean; updatedAt: string } & NoteFormValues;
  subjects: string[];
  folders: FlatFolder[];
  initialFolderId?: string | null;
  notice?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const conflictDialog = useDialog();
  // runSave opens the dialog through a ref, so it doesn't change on every render.
  const openConflict = useRef<() => void>(() => {});

  const initial = useMemo(() => note ?? { ...empty, folderId: initialFolderId }, [note, initialFolderId]);
  const [form, setForm] = useState<NoteFormValues>(initial);
  const [status, setStatus] = useState<Status>(note ? "saved" : "idle");
  const [savedAt, setSavedAt] = useState<string | null>(note?.updatedAt ?? null);
  const [isDraft, setIsDraft] = useState(note?.isDraft ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [publishing, setPublishing] = useState(false);
  const [focus, setFocus] = useState(false);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [restore, setRestore] = useState<Backup | null>(null);
  const [resolving, setResolving] = useState<"" | "mine" | "theirs">("");

  const [savedId, setSavedId] = useState<string | null>(note?.id ?? null);
  const noteId = useRef<string | null>(note?.id ?? null);
  /** The server version the editor's text is based on; a save from an older base is a conflict. */
  const base = useRef<string | null>(note?.updatedAt ?? null);
  const latest = useRef(form);
  const dirty = useRef(false);
  /** Set when saving can't succeed (the note was conflicted, trashed or deleted): autosave pauses. */
  const conflicted = useRef(false);
  const [goneReason, setGoneReason] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retries = useRef(0);
  const retryRef = useRef<() => void>(() => {});
  const backupTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const textarea = useRef<HTMLTextAreaElement>(null);
  // Saves run one after another so the first save can't create two notes.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));

  const folderOptions = useMemo(() => flatten(buildTree(folders)), [folders]);

  const saveBackupNow = useCallback(() => {
    clearTimeout(backupTimer.current);
    if (dirty.current) writeBackup(backupKey(userId, noteId.current), { v: latest.current, base: base.current, at: Date.now() });
  }, [userId]);

  // Offer to restore edits that never reached the server (from a crash, a closed tab or going offline).
  useEffect(() => {
    const b = readBackup(backupKey(userId, note?.id ?? null));
    if (!b) return;
    if (same(b.v, initial) || isBlank(b.v)) clearBackup(backupKey(userId, note?.id ?? null));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    else setRestore(b);
  }, [userId, note?.id, initial]);

  const runSave = useCallback(
    async (publish: boolean, force = false): Promise<boolean> => {
      if (conflicted.current && !force) return false;
      if (!dirty.current && !publish && !force) return true;
      if (!noteId.current && !publish && isBlank(latest.current)) {
        dirty.current = false;
        setStatus("idle");
        return true;
      }
      dirty.current = false;
      setStatus("saving");
      const snapshot = latest.current;
      try {
        const res = await saveNote(noteId.current, snapshot, { publish, baseUpdatedAt: base.current, force });
        if (!res.ok) {
          dirty.current = true;
          if (res.conflict) {
            conflicted.current = true;
            setStatus("conflict");
            openConflict.current();
            return false;
          }
          if (res.gone) {
            // Retrying can't help. Keep the text (and its backup) and offer to save it as a new note.
            conflicted.current = true;
            setGoneReason(res.error);
            setStatus("gone");
            saveBackupNow();
            return false;
          }
          setStatus("error");
          setErrors(res.fieldErrors ?? {});
          if (publish || res.fieldErrors) toast.error(res.error);
          // Validation problems need the user; anything else is retried.
          if (!res.fieldErrors) retryRef.current();
          return false;
        }
        retries.current = 0;
        conflicted.current = false;
        base.current = res.data.updatedAt;
        setErrors({});
        setIsDraft(res.data.isDraft);
        setSavedAt(res.data.updatedAt);
        if (!noteId.current) {
          clearBackup(backupKey(userId, null));
          noteId.current = res.data.id;
          setSavedId(res.data.id);
          // Update the URL without remounting the editor (keeps focus and cursor).
          window.history.replaceState(null, "", `/notes/${res.data.id}/edit`);
        }
        if (dirty.current) {
          setStatus("dirty");
          saveBackupNow();
        } else {
          setStatus("saved");
          clearBackup(backupKey(userId, noteId.current));
        }
        return true;
      } catch {
        dirty.current = true;
        setStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
        saveBackupNow();
        if (publish) toast.error("Could not save. Your changes are kept on this device; we'll retry.");
        retryRef.current();
        return false;
      }
    },
    [toast, userId, saveBackupNow],
  );

  const flush = useCallback(
    (publish = false, force = false) => {
      clearTimeout(timer.current);
      clearTimeout(retryTimer.current);
      const next = queue.current.then(() => runSave(publish, force));
      queue.current = next.catch(() => false);
      return next;
    },
    [runSave],
  );

  useEffect(() => {
    openConflict.current = conflictDialog.open;
  });

  // runSave schedules retries through a ref, since flush (which retries call) is defined after it.
  useEffect(() => {
    retryRef.current = () => {
      clearTimeout(retryTimer.current);
      if (!navigator.onLine) return; // the "online" event retries
      const wait = RETRY_DELAYS[Math.min(retries.current, RETRY_DELAYS.length - 1)]!;
      retries.current++;
      retryTimer.current = setTimeout(() => void flush(), wait);
    };
  }, [flush]);

  function update(patch: Partial<NoteFormValues>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setForm(next);
    dirty.current = true;
    if (!conflicted.current) setStatus((s) => (s === "offline" ? s : "dirty"));
    clearTimeout(timer.current);
    if (!conflicted.current) timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY);
    if (!backupTimer.current) {
      backupTimer.current = setTimeout(() => {
        backupTimer.current = undefined;
        saveBackupNow();
      }, BACKUP_THROTTLE);
    }
  }

  // Warn before closing the tab with unsaved changes; keep a local copy; save pending edits when leaving in-app.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      saveBackupNow();
      e.preventDefault();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden" && dirty.current) {
        saveBackupNow();
        void flush();
      }
    };
    const onOnline = () => {
      retries.current = 0;
      if (dirty.current) void flush();
    };
    const onOffline = () => {
      if (dirty.current) setStatus("offline");
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      clearTimeout(retryTimer.current);
      if (dirty.current) {
        saveBackupNow();
        void flush();
      }
    };
  }, [flush, saveBackupNow]);

  // Ctrl/Cmd+S saves now; Escape leaves focus mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        retries.current = 0;
        void flush();
      } else if (e.key === "Escape" && focus && !document.querySelector("dialog[open]")) {
        setFocus(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flush, focus]);

  // Focus mode hides the app's navigation (marked data-app-chrome) through a flag on <html>.
  useEffect(() => {
    if (!focus) return;
    const root = document.documentElement;
    root.dataset.writing = "focus";
    textarea.current?.focus();
    return () => {
      delete root.dataset.writing;
    };
  }, [focus]);

  async function publish() {
    setPublishing(true);
    retries.current = 0;
    const ok = await flush(true);
    setPublishing(false);
    if (ok && noteId.current) {
      toast.success(note && !note.isDraft ? "Note updated" : "Note saved");
      router.push(`/notes/${noteId.current}`);
    }
  }

  async function remove() {
    clearTimeout(timer.current);
    clearTimeout(retryTimer.current);
    dirty.current = false;
    await queue.current; // let any in-flight save finish first
    clearBackup(backupKey(userId, noteId.current));
    if (!noteId.current) {
      router.push("/notes");
      return;
    }
    const res = await trashNote(noteId.current);
    if (res.ok) {
      toast.success("Moved to trash");
      router.push("/notes");
    } else {
      toast.error(res.error);
    }
  }

  /* ---------------- conflicts */

  async function keepMine() {
    setResolving("mine");
    const ok = await flush(false, true);
    setResolving("");
    if (ok) {
      conflictDialog.close();
      toast.success("Your version is saved");
    }
  }

  async function loadTheirs() {
    setResolving("theirs");
    try {
      const mine = latest.current;
      // Keep the user's text as a separate draft so nothing they typed is lost.
      const copy = await saveNote(null, { ...mine, title: `${mine.title || "Untitled note"} (my edits)`.slice(0, 200) });
      const theirs = noteId.current ? await loadNote(noteId.current) : null;
      if (!copy.ok || !theirs?.ok) {
        toast.error(!copy.ok ? copy.error : theirs && !theirs.ok ? theirs.error : "Couldn't load the saved version");
        return;
      }
      const { updatedAt, isDraft: draft, ...values } = theirs.data;
      latest.current = values;
      setForm(values);
      base.current = updatedAt;
      setSavedAt(updatedAt);
      setIsDraft(draft);
      dirty.current = false;
      conflicted.current = false;
      clearBackup(backupKey(userId, noteId.current));
      setStatus("saved");
      conflictDialog.close();
      toast.success("Loaded the saved version. Your edits are in a separate draft.");
    } finally {
      setResolving("");
    }
  }

  async function saveAsNew() {
    setResolving("mine");
    try {
      const res = await saveNote(null, latest.current);
      if (!res.ok) return void toast.error(res.error);
      clearBackup(backupKey(userId, noteId.current));
      dirty.current = false;
      toast.success("Saved as a new note");
      router.push(`/notes/${res.data.id}/edit`);
    } catch {
      toast.error("Couldn't reach the server. Your text is still here.");
    } finally {
      setResolving("");
    }
  }

  /* ---------------- flashcards from the selection */

  async function cardsFromSelection() {
    if (!selection || !noteId.current) return;
    const { start, end } = selection;
    const ok = await flush();
    if (!ok || dirty.current) {
      toast.error("Save the note first, then try again.");
      return;
    }
    const text = latest.current.content.slice(start, end);
    if (!text.trim()) return;
    const q = new URLSearchParams({ source: `note:${noteId.current}`, from: String(start), to: String(end), h: textHash(text) });
    router.push(`/ai/generate?${q}`);
  }

  const backHref = savedId && !isDraft ? `/notes/${savedId}` : "/notes";

  return (
    <div className={cn("animate-fade-up", focus && "mx-auto max-w-3xl")}>
      <h1 className="sr-only">{note ? "Edit note" : "New note"}</h1>
      {focus ? (
        <div className="sticky top-0 z-20 -mx-4 mb-2 flex items-center justify-between gap-3 bg-canvas/90 px-4 py-2 backdrop-blur-sm">
          <SaveStatus status={status} savedAt={savedAt} onRetry={() => void flush()} onResolve={conflictDialog.open} />
          <Button variant="ghost" size="sm" onClick={() => setFocus(false)} aria-keyshortcuts="Escape">
            <Minimize2 className="h-4 w-4" aria-hidden /> Exit focus <kbd className="text-xs text-muted">Esc</kbd>
          </Button>
        </div>
      ) : (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" aria-hidden /> {savedId && !isDraft ? "Back to note" : "All notes"}
          </Link>
          <div className="flex items-center gap-3">
            <SaveStatus status={status} savedAt={savedAt} onRetry={() => void flush()} onResolve={conflictDialog.open} />
            {isDraft && <Badge tone="warning">Draft</Badge>}
            <Button variant="ghost" size="sm" onClick={() => setFocus(true)} title="Hide everything but the text">
              <Maximize2 className="h-4 w-4" aria-hidden /> Focus
            </Button>
          </div>
        </div>
      )}

      {notice === "stale-selection" && !focus && (
        <Alert tone="warning" className="mb-4">
          The note changed after you selected text for flashcards. Select the text again.
        </Alert>
      )}

      {status === "gone" && (
        <Alert
          tone="danger"
          live
          className="mb-4"
          title={goneReason}
          action={
            <Button size="sm" onClick={saveAsNew} loading={resolving === "mine"}>
              Save as a new note
            </Button>
          }
        >
          Your text is still here and kept on this device, but changes can&apos;t be saved to that note anymore.
        </Alert>
      )}

      {restore && (
        <Alert
          tone="warning"
          live
          className="mb-4"
          title="Unsaved changes found"
          action={
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => {
                  const b = restore;
                  setRestore(null);
                  update(b.v);
                }}
              >
                Restore
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  clearBackup(backupKey(userId, note?.id ?? null));
                  setRestore(null);
                }}
              >
                Discard
              </Button>
            </div>
          }
        >
          Edits from {timeAgo(new Date(restore.at).toISOString())} didn&apos;t reach the server. They were kept on this device.
          {note && restore.base && restore.base !== note.updatedAt && " The note has also changed since then; restoring replaces that version."}
        </Alert>
      )}

      <div className={cn("grid gap-6", !focus && "lg:grid-cols-[1fr_18rem]")}>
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
              className="-mx-2 w-[calc(100%+1rem)] rounded-lg bg-transparent px-2 text-3xl font-semibold tracking-tight text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
            />
            {errors.title && <p className="mt-1 text-sm text-danger">{errors.title}</p>}
          </div>
          <MarkdownEditor
            id="note-content"
            value={form.content}
            onChange={(content) => update({ content })}
            onSelectionChange={setSelection}
            focusMode={focus}
            textareaRef={textarea}
          />
          {errors.content && <p className="text-sm text-danger">{errors.content}</p>}
          {!focus && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Button
                variant="secondary"
                size="sm"
                onClick={cardsFromSelection}
                // aria-disabled keeps it focusable, so keyboard users can find it and read why it's off.
                aria-disabled={!selection || !savedId}
                className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                onMouseDown={(e) => e.preventDefault()}
              >
                <Sparkles className="h-4 w-4" aria-hidden /> Flashcards from selection
              </Button>
              <span className="text-xs text-muted" aria-live="polite">
                {!savedId
                  ? "Write something first: the note needs to be saved."
                  : selection
                    ? `${selection.text.trim().length.toLocaleString("en-US")} characters selected`
                    : "Select text in the editor to turn just that part into cards."}
              </span>
            </div>
          )}
        </div>

        {!focus && (
          <aside aria-label="Note details" className="space-y-5 lg:pt-14">
            <Field label="Folder" htmlFor="note-folder" error={errors.folderId}>
              <select
                id="note-folder"
                value={form.folderId ?? ""}
                onChange={(e) => update({ folderId: e.target.value || null })}
                className={cn(inputClass, "h-10")}
              >
                <option value="">No folder</option>
                {folderOptions.map((f) => (
                  <option key={f.id} value={f.id}>
                    {" ".repeat(f.depth)}
                    {f.name}
                  </option>
                ))}
              </select>
            </Field>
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
                  variant="danger-ghost"
                  title={savedId ? "Move this note to the trash?" : "Discard this note?"}
                  description={
                    savedId
                      ? `You can restore it from the trash for ${TRASH_DAYS} days.`
                      : "It was never saved, so your text will be lost."
                  }
                  confirmLabel={savedId ? "Move to trash" : "Discard"}
                  onConfirm={remove}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  {savedId ? "Move to trash" : "Discard"}
                </ConfirmButton>
              )}
              <p className="text-xs text-muted">
                Changes save automatically and are kept on this device until they reach the server. Press ⌘/Ctrl+S to
                save now.
              </p>
            </div>
          </aside>
        )}
      </div>

      <Dialog
        control={conflictDialog}
        dismissible={false}
        title="This note changed somewhere else"
        description="It was edited in another tab or on another device after you opened it. Choose which version to keep."
        footer={
          <>
            <Button variant="secondary" onClick={loadTheirs} loading={resolving === "theirs"} disabled={!!resolving}>
              Use the saved version
            </Button>
            <Button onClick={keepMine} loading={resolving === "mine"} disabled={!!resolving}>
              Keep my version
            </Button>
          </>
        }
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">
          <li>
            <strong className="font-medium text-ink">Keep my version</strong> replaces the other changes with what&apos;s
            on this screen.
          </li>
          <li>
            <strong className="font-medium text-ink">Use the saved version</strong> loads the other changes. What you
            typed here is kept as a separate draft, so nothing is lost.
          </li>
        </ul>
      </Dialog>
    </div>
  );
}

function SaveStatus({
  status,
  savedAt,
  onRetry,
  onResolve,
}: {
  status: Status;
  savedAt: string | null;
  onRetry: () => void;
  onResolve: () => void;
}) {
  if (status === "idle") return null;
  if (status === "error" || status === "offline" || status === "conflict" || status === "gone") {
    const text =
      status === "gone"
        ? "Not saved"
        : status === "offline"
        ? "Offline: changes kept on this device"
        : status === "conflict"
          ? "Not saved: changed elsewhere"
          : "Couldn't save, retrying";
    const Icon = status === "offline" ? CloudOff : AlertCircle;
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-danger" role="status">
        <Icon className="h-3.5 w-3.5" aria-hidden /> {text}
        {status === "error" && (
          <button type="button" onClick={onRetry} className="font-medium underline">
            Retry now
          </button>
        )}
        {status === "conflict" && (
          <button type="button" onClick={onResolve} className="font-medium underline">
            Resolve
          </button>
        )}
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
