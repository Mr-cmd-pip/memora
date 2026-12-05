"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SegmentedControl } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { LazyMarkdown } from "@/components/markdown-lazy";
import { formatScan, saveScanAsNotes, saveScanDocument } from "@/actions/scan";
import { PROMPT_OVERHEAD_TOKENS, estimateParts, estimateTokens } from "@/lib/ai/budget";
import { findInjection } from "@/lib/ai/injection";
import { PROCESS_OPTIONS, type ProcessMode } from "@/lib/scan/limits";
import type { ScanPage } from "@/lib/scan/types";
import { cn } from "@/lib/utils";

const STATUS: Record<string, string> = {
  clean: "Organizing notes…",
  summary: "Organizing notes…",
  detailed: "Organizing notes…",
  reviewer: "Organizing notes…",
  keyterms: "Organizing notes…",
};

/** What the scan looks like with no AI involved: the text of each page, under a page heading when there are several. */
export function originalMarkdown(pages: ScanPage[]) {
  const texts = pages.map((p) => p.read?.text.trim() ?? "");
  if (pages.length === 1) return texts[0] ?? "";
  return texts.map((t, i) => (t ? `## Page ${i + 1}\n\n${t}` : "")).filter(Boolean).join("\n\n");
}

export function ProcessStep({ pages, defaultTitle }: { pages: ScanPage[]; defaultTitle: string }) {
  const router = useRouter();
  const toast = useToast();
  const [mode, setMode] = useState<ProcessMode>("original");
  const [title, setTitle] = useState(defaultTitle);
  const [titleError, setTitleError] = useState("");
  const [results, setResults] = useState<Partial<Record<ProcessMode, string>>>({});
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const texts = useMemo(() => pages.map((p) => p.read?.text.trim() ?? ""), [pages]);
  const combined = useMemo(() => texts.filter(Boolean).join("\n\n"), [texts]);
  const option = PROCESS_OPTIONS.find((o) => o.id === mode)!;
  const result = mode === "original" ? (results.original ?? originalMarkdown(pages)) : (results[mode] ?? null);
  const injection = useMemo(() => (option.ai ? findInjection(combined) : []), [combined, option.ai]);
  const parts = estimateParts(combined.length);
  const tokensIn = estimateTokens(combined.length) + parts * PROMPT_OVERHEAD_TOKENS;
  const empty = combined.length === 0;
  const handoff = mode === "flashcards" || mode === "quiz";

  function checkTitle() {
    if (!title.trim()) {
      setTitleError("Give the scan a title");
      return false;
    }
    setTitleError("");
    return true;
  }

  async function generate() {
    if (!checkTitle() || mode === "original" || handoff) return;
    setError("");
    setBusy(STATUS[mode] ?? "Working…");
    const res = await formatScan({ title, text: combined, mode: mode as "clean" | "summary" | "detailed" | "reviewer" | "keyterms" }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Your text is still here; try again." }));
    setBusy("");
    if (!res.ok) return setError(res.error);
    setResults((r) => ({ ...r, [mode]: res.data.markdown }));
    setTab("edit");
  }

  async function openInStudio() {
    if (!checkTitle()) return;
    setError("");
    setBusy("Finalizing document…");
    const res = await saveScanDocument({ title, pages: texts.filter(Boolean) }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
    if (!res.ok) {
      setBusy("");
      return setError(res.error);
    }
    router.push(`/ai/generate?source=document:${res.data.id}${mode === "quiz" ? "&then=exam" : ""}`);
  }

  async function saveNotes(as: "one" | "separate") {
    if (!checkTitle()) return;
    setError("");
    setBusy("Finalizing document…");
    const body = as === "separate" ? texts : [result ?? ""];
    const res = await saveScanAsNotes({ title, pages: body, as: as === "separate" ? "separate" : "one" }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Your text is still here; try again." }));
    if (!res.ok) {
      setBusy("");
      return setError(res.error);
    }
    toast.success(res.data.ids.length === 1 ? "Saved as a note" : `Saved ${res.data.ids.length} notes`);
    router.push(res.data.ids.length === 1 ? `/notes/${res.data.ids[0]}` : "/notes");
  }

  return (
    <div className="space-y-6">
      <Field label="Title" htmlFor="scan-title" error={titleError}>
        <Input id="scan-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} onBlur={checkTitle} autoComplete="off" />
      </Field>

      {empty && <Alert tone="warning" title="No text was found">None of the pages produced any text. Go back and retake them closer and sharper, or read them with AI.</Alert>}

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink-soft">What should Card.io make from this scan?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {PROCESS_OPTIONS.map((o) => (
            <label
              key={o.id}
              className={cn(
                "flex cursor-pointer items-start gap-2 rounded-xl border p-3 pl-2.5",
                mode === o.id ? "border-accent bg-accent-soft" : "border-line bg-surface hover:border-faint",
              )}
            >
              <span className="relative mt-0.5 grid h-6 w-6 shrink-0 place-items-center">
                <input type="radio" name="scan-mode" value={o.id} checked={mode === o.id} onChange={() => { setMode(o.id); setError(""); }} className="peer absolute inset-0 m-0 cursor-pointer opacity-0" />
                <span aria-hidden className="pointer-events-none h-5 w-5 rounded-full border-2 border-faint bg-surface peer-checked:border-accent peer-checked:bg-accent peer-checked:shadow-[inset_0_0_0_3px_var(--color-surface)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent" />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  {o.label}
                  {o.ai && <Badge tone="accent"><Sparkles className="h-3 w-3" aria-hidden /> AI</Badge>}
                </span>
                <span className="mt-0.5 block text-sm text-muted">{o.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {option.ai && !empty && !handoff && (
        <p className="text-sm text-muted">
          This sends the <strong className="font-medium text-ink-soft">text</strong> (not the photos) to the AI provider: about {tokensIn.toLocaleString("en-US")} input tokens in {parts === 1 ? "1 request" : `${parts} requests`}. Results are cached, so running the same option again is free.
        </p>
      )}
      {injection.length > 0 && (
        <Alert tone="warning" title="Some text looks like instructions to an AI">
          It will be treated only as material to study and never followed. Lines noticed: {injection.map((l) => `“${l}”`).join(", ")}
        </Alert>
      )}

      {error && <Alert tone="danger" live>{error}</Alert>}

      {handoff ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={openInStudio} disabled={empty || !!busy} loading={!!busy}>
            <Sparkles className="h-4 w-4" aria-hidden /> {mode === "quiz" ? "Choose quiz settings in AI Studio" : "Choose flashcard settings in AI Studio"}
          </Button>
          <p className="text-sm text-muted">
            {mode === "quiz" ? "Keeps the text as a private document, generates questions you approve, then opens the deck as a practice exam." : "Keeps the text as a private document and opens the flashcard generator. You approve every card."}
          </p>
        </div>
      ) : (
        <>
          {option.ai && (
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={generate} disabled={empty || !!busy} loading={!!busy}>
                <Sparkles className="h-4 w-4" aria-hidden /> {result ? "Generate again" : `Generate ${option.label.toLowerCase()}`}
              </Button>
              {busy && <span role="status" className="flex items-center gap-2 text-sm text-muted"><Spinner className="h-4 w-4" /> {busy}</span>}
            </div>
          )}

          {result !== null && !empty && (
            <section aria-label="Preview and edit" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold">{mode === "original" ? "Your notes" : "Generated notes"}</h3>
                <SegmentedControl name="scan-tab" legend="Show" value={tab} onChange={setTab} options={[{ value: "edit", label: "Edit" }, { value: "preview", label: "Preview" }]} />
              </div>
              {tab === "edit" ? (
                <>
                  <label htmlFor="scan-result" className="sr-only">Notes (Markdown)</label>
                  <Textarea id="scan-result" value={result} onChange={(e) => setResults((r) => ({ ...r, [mode]: e.target.value }))} rows={16} className="font-mono text-[0.9rem] leading-relaxed" />
                </>
              ) : (
                <div className="min-h-40 rounded-xl border border-line bg-surface p-5"><LazyMarkdown>{result}</LazyMarkdown></div>
              )}
              {option.ai && <p className="text-xs text-muted">AI can make mistakes. Check the notes against your photos before you rely on them.</p>}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button onClick={() => saveNotes("one")} disabled={!result.trim() || !!busy} loading={!!busy && !option.ai}>
                  Save as a note
                </Button>
                {mode === "original" && pages.length > 1 && (
                  <Button variant="secondary" onClick={() => saveNotes("separate")} disabled={!!busy}>
                    Save each page as its own note
                  </Button>
                )}
              </div>
              {busy && !option.ai && <p role="status" className="text-sm text-muted">{busy}</p>}
            </section>
          )}
        </>
      )}
    </div>
  );
}
