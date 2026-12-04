"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CheckCircle2, FileUp, XCircle } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { MAX_PDF_PAGES, MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "@/lib/upload-limits";
import { UPLOAD_ACCEPT, UPLOAD_EXTENSIONS, extensionOf } from "@/lib/document-formats";
import { Elapsed } from "@/components/ui/elapsed";

type Status =
  | { state: "idle" }
  | { state: "uploading"; name: string; pct: number }
  | { state: "processing"; name: string; slow: boolean }
  | { state: "done"; name: string; pages: number; chars: number; duplicate: boolean }
  | { state: "error"; message: string };

/** Pre-checks run in the browser for quick feedback; the server validates everything again. */
function precheck(file: File) {
  const ext = extensionOf(file.name);
  if (ext === "ppt") return "Old PowerPoint (.ppt) files aren't supported. Save the presentation as .pptx and upload that.";
  if (!(UPLOAD_EXTENSIONS as readonly string[]).includes(ext)) {
    return "This file type isn't supported. Upload PDF, Word, PowerPoint, Markdown, text, image (PNG, JPEG, WebP) or ZIP files.";
  }
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) {
    return `Files can be up to ${MAX_UPLOAD_LABEL} (this one is ${(file.size / 1024 / 1024).toFixed(1)} MB). Try splitting it, compressing images, or zipping text files.`;
  }
  return null;
}

export function DocumentUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [dragging, setDragging] = useState(false);
  const busy = status.state === "uploading" || status.state === "processing";

  function upload(file: File) {
    const problem = precheck(file);
    // Images and archives may need text recognition, which takes longer.
    const slow = /^(png|jpe?g|webp|zip)$/.test(extensionOf(file.name));
    if (problem) return setStatus({ state: "error", message: problem });

    const body = new FormData();
    body.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const pct = Math.round((e.loaded / e.total) * 100);
      setStatus(pct >= 100 ? { state: "processing", name: file.name, slow } : { state: "uploading", name: file.name, pct });
    };
    xhr.upload.onload = () => setStatus({ state: "processing", name: file.name, slow });
    xhr.onload = () => {
      const res = xhr.response as { ok: boolean; id?: string; error?: string; pageCount?: number; charCount?: number; duplicate?: boolean } | null;
      if (xhr.status === 200 && res?.ok && res.id) {
        setStatus({ state: "done", name: file.name, pages: res.pageCount ?? 0, chars: res.charCount ?? 0, duplicate: !!res.duplicate });
        router.push(`/ai/documents/${res.id}`);
      } else {
        // A 413 from the hosting platform arrives before our route runs, so it has no JSON body.
        const fallback = xhr.status === 413 ? `Files can be up to ${MAX_UPLOAD_LABEL}.` : `Upload failed (${xhr.status}). Try again.`;
        setStatus({ state: "error", message: res?.error ?? fallback });
      }
    };
    xhr.onerror = () => setStatus({ state: "error", message: "Upload failed. Check your connection and try again." });
    xhr.ontimeout = () => setStatus({ state: "error", message: "The upload timed out. Try a smaller file." });
    xhr.timeout = 300_000;
    setStatus({ state: "uploading", name: file.name, pct: 0 });
    xhr.send(body);
  }

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file && !busy) upload(file);
        }}
        className={cn(
          "flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
          dragging ? "border-accent bg-accent-soft/40" : "border-line bg-surface",
        )}
      >
        <FileUp className="mb-2 h-6 w-6 text-accent" aria-hidden />
        <p className="font-medium">Drop a file here</p>
        <p className="mt-1 text-sm text-ink-soft">PDF, Word, PowerPoint, Markdown, text, images or a ZIP of them</p>
        <p id="upload-size-limit" className="mt-2 inline-flex items-center rounded-full border border-line bg-canvas px-2.5 py-0.5 text-xs font-medium text-ink-soft">
          Maximum file size: {MAX_UPLOAD_LABEL}
        </p>
        <p className="mt-2 max-w-md text-xs text-muted">
          PDFs up to {MAX_PDF_PAGES} pages. Text in photos and screenshots (PNG, JPEG, WebP) is read automatically, in
          English. Only the extracted text is kept; the file itself is discarded.
        </p>
        <label
          className={cn(
            "mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent-hover",
            "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent",
            busy && "pointer-events-none opacity-60",
          )}
        >
          Choose file
          <input
            ref={input}
            type="file"
            accept={UPLOAD_ACCEPT}
            className="sr-only"
            aria-describedby="upload-size-limit"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      <div className="mt-3 min-h-6 text-sm" role="status" aria-live="polite">
        {status.state === "uploading" && (
          <div>
            <p className="flex items-center gap-2 text-muted">
              <Spinner className="h-4 w-4" /> Uploading {status.name}… {status.pct}%
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full bg-accent transition-[width]" style={{ width: `${status.pct}%` }} />
            </div>
          </div>
        )}
        {status.state === "processing" && (
          <p className="flex items-center gap-2 text-muted">
            <Spinner className="h-4 w-4" /> {status.slow ? "Reading text from" : "Extracting text from"} {status.name}…
            <Elapsed className="ml-auto text-xs tabular-nums" />
          </p>
        )}
        {status.state === "processing" && status.slow && (
          <p className="mt-1 text-xs text-muted">Reading text in images can take up to a minute.</p>
        )}
        {status.state === "done" && (
          <p className="flex items-center gap-2 text-success-ink">
            <CheckCircle2 className="h-4 w-4" aria-hidden />
            {status.duplicate
              ? "You've uploaded this file before. Opening it…"
              : `Extracted ${status.chars.toLocaleString("en-US")} characters. Opening…`}
          </p>
        )}
        {status.state === "error" && (
          <p className="flex items-start gap-2 text-danger" role="alert">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {status.message}
          </p>
        )}
      </div>
    </div>
  );
}
