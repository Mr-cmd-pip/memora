"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { importNotes } from "@/actions/notes";
import { Button } from "@/components/ui/button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { MAX_FOLDER_DEPTH } from "@/lib/folders";
import { parseMarkdownFile, type NoteFile } from "@/lib/note-text";
import {
  IMPORT_BATCH_BYTES,
  MAX_IMPORT_BATCH,
  MAX_IMPORT_FILES,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ZIP_BYTES,
} from "@/lib/note-limits";
import { pluralize } from "@/lib/utils";

const TEXT_EXT = /\.(md|markdown|txt)$/i;
const MAX_CONTENT = 200_000;
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

/** Fit a parsed file to the server's rules, so one odd file doesn't fail a whole batch. */
function clean(n: NoteFile): NoteFile {
  const tags = [
    ...new Set(
      n.tags
        .map((t) => t.toLowerCase().replace(/[^\p{L}\p{N} _\-+#.]/gu, "").trim().slice(0, 32))
        .filter(Boolean),
    ),
  ].slice(0, 20);
  return {
    title: n.title.trim().slice(0, 200),
    description: n.description.trim().slice(0, 500),
    subject: n.subject.trim().slice(0, 60),
    category: n.category.trim().slice(0, 40),
    tags,
    folder: n.folder.map((f) => f.trim().slice(0, 60)).filter(Boolean).slice(0, MAX_FOLDER_DEPTH),
    content: n.content,
  };
}

type Parsed = { notes: NoteFile[]; skipped: string[] };

async function readFiles(files: File[]): Promise<Parsed> {
  const notes: NoteFile[] = [];
  const skipped: string[] = [];
  const decoder = new TextDecoder("utf-8");
  const add = (name: string, text: string, dirs: string[]) => {
    if (notes.length >= MAX_IMPORT_FILES) return void skipped.push(`${name}: more than ${MAX_IMPORT_FILES} files`);
    const n = parseMarkdownFile(text, name);
    if (n.content.length > MAX_CONTENT) return void skipped.push(`${name}: longer than ${MAX_CONTENT.toLocaleString("en-US")} characters`);
    // Folders inside a zip become folders, unless the file names its own.
    notes.push(clean(n.folder.length ? n : { ...n, folder: dirs }));
  };

  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      if (file.size > MAX_IMPORT_ZIP_BYTES) {
        skipped.push(`${file.name}: zip files can be up to ${mb(MAX_IMPORT_ZIP_BYTES)}`);
        continue;
      }
      const { unzipSync } = await import("fflate");
      let entries: Record<string, Uint8Array>;
      try {
        entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
          // Only unpack text files of a sensible size (guards against zip bombs).
          filter: (f) =>
            TEXT_EXT.test(f.name) &&
            !/(^|\/)(__MACOSX|\.)/.test(f.name) &&
            f.originalSize <= MAX_IMPORT_FILE_BYTES,
        });
      } catch {
        skipped.push(`${file.name}: not a readable zip file`);
        continue;
      }
      for (const [path, bytes] of Object.entries(entries).sort(([a], [b]) => a.localeCompare(b))) {
        const parts = path.split("/").filter(Boolean);
        const name = parts.pop() ?? path;
        add(name, decoder.decode(bytes), parts);
      }
    } else if (TEXT_EXT.test(file.name)) {
      if (file.size > MAX_IMPORT_FILE_BYTES) {
        skipped.push(`${file.name}: files can be up to ${mb(MAX_IMPORT_FILE_BYTES)}`);
        continue;
      }
      add(file.name, await file.text(), []);
    } else {
      skipped.push(`${file.name}: not a .md, .txt or .zip file`);
    }
  }
  return { notes, skipped };
}

/** Split notes into requests under the server-action size limit. */
function batches(notes: NoteFile[]) {
  const out: NoteFile[][] = [];
  let cur: NoteFile[] = [];
  let bytes = 0;
  for (const n of notes) {
    const size = JSON.stringify(n).length * 2; // worst case: UTF-16-ish overhead for non-ASCII
    if (cur.length && (cur.length >= MAX_IMPORT_BATCH || bytes + size > IMPORT_BATCH_BYTES)) {
      out.push(cur);
      cur = [];
      bytes = 0;
    }
    cur.push(n);
    bytes += size;
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Import Markdown or text files (or a Card.io export zip) as notes. */
export function ImportNotes({ folderId, folderName }: { folderId: string | null; folderName?: string }) {
  const router = useRouter();
  const toast = useToast();
  const dialog = useDialog();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ imported: number; skipped: string[]; error?: string } | null>(null);

  function reset() {
    setResult(null);
    setProgress(null);
    if (input.current) input.current.value = "";
  }

  async function run() {
    const files = [...(input.current?.files ?? [])];
    if (!files.length) return;
    setBusy(true);
    setResult(null);
    let imported = 0;
    try {
      const { notes, skipped } = await readFiles(files);
      const parts = batches(notes);
      setProgress({ done: 0, total: notes.length });
      for (const part of parts) {
        const res = await importNotes(part, folderId);
        if (!res.ok) {
          setResult({ imported, skipped, error: res.error });
          return;
        }
        imported += res.data.count;
        setProgress({ done: imported, total: notes.length });
      }
      setResult({ imported, skipped });
      if (imported) {
        toast.success(`Imported ${pluralize(imported, "note")}`);
        router.refresh();
      }
    } catch {
      setResult({ imported, skipped: [], error: "The import stopped. Check your connection; notes imported so far are kept." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          reset();
          dialog.open();
        }}
      >
        <Upload className="h-4 w-4" aria-hidden /> Import
      </Button>
      <Dialog
        control={dialog}
        dismissible={!busy}
        title="Import notes"
        description={`Markdown (.md), text (.txt), or a Card.io export (.zip)${folderName ? `. They go into “${folderName}”` : ""}.`}
        footer={
          result ? (
            <Button onClick={dialog.close}>Done</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={dialog.close} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={run} loading={busy}>
                Import
              </Button>
            </>
          )
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink">
              Files
            </label>
            <input
              ref={input}
              id={inputId}
              type="file"
              multiple
              accept=".md,.markdown,.txt,.zip,text/markdown,text/plain,application/zip"
              disabled={busy}
              aria-describedby={`${inputId}-hint`}
              className="block w-full text-sm text-ink-soft file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink hover:file:bg-canvas"
            />
            <p id={`${inputId}-hint`} className="mt-1.5 text-xs text-muted">
              Up to {MAX_IMPORT_FILES} notes. Front matter (title, subject, tags, folder) is read when present; otherwise
              the first heading or the file name becomes the title. Imported notes are private.
            </p>
          </div>
          {progress && (
            <div>
              <progress className="meter" value={progress.done} max={Math.max(1, progress.total)} aria-label="Import progress" />
              <p className="mt-1 text-xs text-muted tabular-nums" aria-live="polite">
                {progress.done} of {progress.total} imported
              </p>
            </div>
          )}
          {result && (
            <Alert tone={result.error ? "danger" : result.skipped.length ? "warning" : "success"} live>
              <p>
                {result.imported ? `Imported ${pluralize(result.imported, "note")}.` : "Nothing was imported."}
                {result.error && ` ${result.error}`}
              </p>
              {result.skipped.length > 0 && (
                <details className="mt-1">
                  <summary className="cursor-pointer">{pluralize(result.skipped.length, "file")} skipped</summary>
                  <ul className="mt-1 list-disc pl-5 text-xs">
                    {result.skipped.slice(0, 50).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </details>
              )}
            </Alert>
          )}
        </div>
      </Dialog>
    </>
  );
}
