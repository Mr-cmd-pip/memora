"use client";

import { useEffect, useRef } from "react";
import { Bot, ScanText } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/field";
import { LOW_PAGE_CONFIDENCE, MAX_AI_PAGES } from "@/lib/scan/limits";
import type { ScanPage } from "@/lib/scan/types";
import { needsAttention, type useScanReader } from "./use-reader";

type Reader = ReturnType<typeof useScanReader>;

/** Select the first match of a word in a page's text so the student can compare it with the photo. */
function jumpTo(area: HTMLTextAreaElement | null, word: string) {
  if (!area) return;
  const i = area.value.indexOf(word);
  area.focus();
  if (i >= 0) {
    area.setSelectionRange(i, i + word.length);
    // Bring the selection into view inside the textarea.
    const before = area.value.slice(0, i).split("\n").length - 1;
    area.scrollTop = Math.max(0, before * 22 - area.clientHeight / 2);
  }
}

export function ExtractStep({ pages, reader, onText }: { pages: ScanPage[]; reader: Reader; onText: (id: string, text: string) => void }) {
  const areas = useRef(new Map<string, HTMLTextAreaElement | null>());
  const started = useRef(false);
  const { readAll, busy } = reader;

  // Opening this step is the student's request to read: start on any page that hasn't been read.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (pages.some((p) => !p.read)) void readAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flagged = pages.filter(needsAttention);
  const unread = pages.filter((p) => !p.read);

  return (
    <div className="space-y-5">
      {busy && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4" role="status">
          <span className="flex items-center gap-2.5 text-sm font-medium">
            <Spinner className="h-4 w-4" /> {reader.status || "Working…"}
          </span>
          <Button variant="secondary" size="sm" onClick={reader.stop}>
            Stop
          </Button>
        </div>
      )}
      {reader.error && (
        <Alert
          tone="danger"
          live
          title="Couldn't finish reading"
          action={
            unread.length ? (
              <Button size="sm" variant="secondary" onClick={() => void readAll()} disabled={busy}>
                Try again
              </Button>
            ) : undefined
          }
        >
          {reader.error}
        </Alert>
      )}

      {!busy && flagged.length > 0 && (
        <Alert
          tone="warning"
          title={`${flagged.length === 1 ? "One page was" : `${flagged.length} pages were`} hard to read`}
          action={
            <Button size="sm" variant="secondary" onClick={() => void reader.readWithAi(flagged.map((p) => p.id))}>
              <Bot className="h-4 w-4" aria-hidden /> Read with AI
            </Button>
          }
        >
          Text recognition on this server is best for clear print. Handwriting, diagrams, equations or other languages usually read better with AI, which needs your OK to send the photo
          {flagged.length > MAX_AI_PAGES ? ` (up to ${MAX_AI_PAGES} pages at a time)` : ""}.
        </Alert>
      )}

      <ol className="space-y-6">
        {pages.map((p, i) => {
          const r = p.read;
          return (
            <li key={p.id} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold">Page {i + 1}</h3>
                {r && <Badge tone={r.source === "ai" ? "accent" : "neutral"}>{r.source === "ai" ? "Read with AI" : "Read on this server"}</Badge>}
                {r?.confidence !== null && r?.confidence !== undefined && (
                  <span className={`text-xs ${r.confidence < LOW_PAGE_CONFIDENCE ? "font-medium text-warning-ink" : "text-muted"}`}>Confidence {r.confidence}%</span>
                )}
                <span className="grow" />
                {r && (
                  <Button variant="ghost" size="sm" onClick={() => void reader.readWithAi([p.id])} disabled={busy}>
                    <Bot className="h-4 w-4" aria-hidden /> {r.source === "ai" ? "Read with AI again" : "Read with AI"}
                  </Button>
                )}
              </div>

              {p.note && <p className="mt-2 text-sm text-ink-soft">{p.note}</p>}

              {r ? (
                <>
                  <label htmlFor={`text-${p.id}`} className="sr-only">
                    Text of page {i + 1}
                  </label>
                  <Textarea
                    id={`text-${p.id}`}
                    ref={(el) => void areas.current.set(p.id, el)}
                    value={r.text}
                    onChange={(e) => onText(p.id, e.target.value)}
                    rows={Math.min(18, Math.max(5, r.text.split("\n").length + 1))}
                    spellCheck={false}
                    className="mt-3 font-mono text-[0.9rem] leading-relaxed"
                    placeholder="No text was found on this page."
                  />
                  {!!r.unclear && (
                    <p className="mt-2 text-sm text-warning-ink">
                      {r.unclear === 1 ? "1 line was" : `${r.unclear} lines were`} too hard to read and marked [unclear]. Check {r.unclear === 1 ? "it" : "them"} against your photo and type what it says.
                    </p>
                  )}
                  {r.raw && r.raw.trim() !== r.text.trim() && (
                    <details className="mt-3 rounded-lg border border-line bg-surface-muted px-3 py-2">
                      <summary className="cursor-pointer text-sm font-medium text-ink-soft">Compare with what the scanner first read</summary>
                      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-[0.8rem] leading-relaxed text-muted">{r.raw}</pre>
                    </details>
                  )}
                  {r.uncertain.length > 0 && (
                    <div className="mt-3">
                      <p className="text-sm font-medium text-ink-soft" id={`check-${p.id}`}>
                        Check these words against your photo
                      </p>
                      <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-labelledby={`check-${p.id}`}>
                        {r.uncertain.map((w) => (
                          <li key={w}>
                            <button
                              type="button"
                              onClick={() => jumpTo(areas.current.get(p.id) ?? null, w)}
                              disabled={!r.text.includes(w)}
                              className="inline-flex min-h-8 items-center rounded-md border border-warning-line bg-warning-soft px-2.5 text-sm text-warning-ink hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
                              aria-label={`Find “${w}” in the text of page ${i + 1}`}
                            >
                              {w}
                            </button>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1.5 text-xs text-muted">Selecting one highlights it in the text above so you can fix it.</p>
                    </div>
                  )}
                </>
              ) : (
                <p className="mt-3 flex items-center gap-2 text-sm text-muted">
                  <ScanText className="h-4 w-4" aria-hidden /> {busy ? "Waiting to be read…" : "Not read yet."}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
