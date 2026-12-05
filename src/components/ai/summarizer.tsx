"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Pencil, Save, Sparkles, Trash2 } from "lucide-react";
import { saveSummary, summarizeSource } from "@/actions/ai";
import { AiProviderNotice, type AiMode } from "./mode-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormError, Input, Textarea, inputClass } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { LazyMarkdown } from "@/components/markdown-lazy";
import { cn } from "@/lib/utils";
import { PageRange, defaultRange, rangeChars, type Range, type SourceInfo } from "./page-range";
import { Elapsed } from "@/components/ui/elapsed";

type Result = { summary: string; keyPoints: string[]; keyTerms: { term: string; definition: string }[] };

export function Summarizer({ source, maxChars, remaining }: { source: SourceInfo; maxChars: number; remaining: number }) {
  const router = useRouter();
  const toast = useToast();
  const [range, setRange] = useState<Range | null>(source.pageChars ? defaultRange(source.pageChars, maxChars) : null);
  const [result, setResult] = useState<Result | null>(null);
  const [mode, setMode] = useState<AiMode>("balanced");
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const chars = rangeChars(source, range);
  const tooLong = chars > maxChars;

  async function run() {
    if (result && !window.confirm("Replace the current summary?")) return;
    setLoading(true);
    setError("");
    const res = await summarizeSource({
      source: source.ref,
      mode,
      ...(range ? { pageFrom: range.from, pageTo: range.to } : {}),
    }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Check your connection." }));
    setLoading(false);
    if (!res.ok) return setError(res.error);
    setResult(res.data);
    setEditing(false);
  }

  async function save() {
    if (!result) return;
    setSaving(true);
    setError("");
    const res = await saveSummary({
      source: source.ref,
      summary: result.summary,
      keyPoints: result.keyPoints.filter((p) => p.trim()),
      keyTerms: result.keyTerms.filter((t) => t.term.trim() && t.definition.trim()),
    }).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
    if (!res.ok) {
      setSaving(false);
      return setError(res.error);
    }
    toast.success("Summary saved");
    router.push(`/ai/summaries/${res.data.id}`);
  }

  const set = (patch: Partial<Result>) => setResult((r) => (r ? { ...r, ...patch } : r));
  const rangeLabel =
    range && source.pageChars && source.pageChars.length > 1 ? ` (${source.unit}s ${range.from}–${range.to})` : "";

  return (
    <div className="animate-fade-up">
      <Link href={source.href} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {source.title}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight text-balance">Summarize</h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        A concise summary of <span className="font-medium text-ink">{source.title}</span> with key points and terms. The
        original stays exactly as it is; saved summaries are private to you.
      </p>

      <Card className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between">
        {source.pageChars && range ? (
          <PageRange source={source} range={range} onChange={setRange} max={maxChars} disabled={loading} />
        ) : (
          <p className={cn("text-sm", tooLong ? "text-danger" : "text-muted")}>
            {chars.toLocaleString("en-US")} characters
            {tooLong && ` — over the ${maxChars.toLocaleString("en-US")} limit. Split this note into shorter parts.`}
          </p>
        )}
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted">Mode</span>
            <select value={mode} onChange={(e) => setMode(e.target.value as AiMode)} disabled={loading} className={cn(inputClass, "h-9 w-auto")}>
              <option value="economy">Economy</option>
              <option value="balanced">Balanced</option>
              <option value="comprehensive">Comprehensive (more tokens)</option>
            </select>
          </label>
          <Button onClick={run} loading={loading} disabled={tooLong || saving}>
            {!loading && <Sparkles className="h-4 w-4" aria-hidden />}
            {loading ? "Summarizing…" : result ? "Summarize again" : "Summarize"}
          </Button>
          <span className="text-xs text-muted">{remaining} AI requests left this hour</span>
        </div>
      </Card>
      <AiProviderNotice className="-mt-4 mb-6" />

      <FormError message={error} />

      {loading && !result && (
        <Card className="flex flex-col items-center gap-3 p-10 text-center" role="status">
          <Spinner className="h-6 w-6" />
          <p className="font-medium">Reading and summarizing…</p>
          <p className="text-sm text-muted">This can take up to a minute or two for long material.</p>
          <Elapsed className="text-xs text-muted tabular-nums" />
        </Card>
      )}

      {result && (
        <div className="mt-4 space-y-5">
          <Card className="p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Summary{rangeLabel}</h2>
              <Button variant="ghost" size="sm" onClick={() => setEditing((e) => !e)}>
                <Pencil className="h-4 w-4" aria-hidden /> {editing ? "Preview" : "Edit"}
              </Button>
            </div>
            {editing ? (
              <>
                <label htmlFor="summary-text" className="sr-only">Summary text</label>
                <Textarea
                  id="summary-text"
                  rows={10}
                  value={result.summary}
                  onChange={(e) => set({ summary: e.target.value })}
                  maxLength={8000}
                />
              </>
            ) : (
              <LazyMarkdown>{result.summary}</LazyMarkdown>
            )}
          </Card>

          {(result.keyPoints.length > 0 || editing) && (
            <Card className="p-5 sm:p-6">
              <h2 className="mb-3 text-lg font-semibold">Key points</h2>
              <ul className="space-y-2">
                {result.keyPoints.map((p, i) => (
                  <li key={i} className="flex items-start gap-2">
                    {editing ? (
                      <>
                        <Input
                          aria-label={`Key point ${i + 1}`}
                          value={p}
                          maxLength={500}
                          onChange={(e) => set({ keyPoints: result.keyPoints.map((x, j) => (j === i ? e.target.value : x)) })}
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove key point ${i + 1}`}
                          onClick={() => set({ keyPoints: result.keyPoints.filter((_, j) => j !== i) })}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </>
                    ) : (
                      <>
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                        <span className="text-ink-soft">{p}</span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {result.keyTerms.length > 0 && (
            <Card className="p-5 sm:p-6">
              <h2 className="mb-3 text-lg font-semibold">Key terms</h2>
              <dl className="divide-y divide-line">
                {result.keyTerms.map((t, i) => (
                  <div key={i} className="grid gap-1 py-2.5 sm:grid-cols-[12rem_1fr_auto] sm:gap-4">
                    <dt className="font-medium">{t.term}</dt>
                    <dd className="text-ink-soft">{t.definition}</dd>
                    {editing && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove term ${t.term}`}
                        onClick={() => set({ keyTerms: result.keyTerms.filter((_, j) => j !== i) })}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    )}
                  </div>
                ))}
              </dl>
            </Card>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={save} loading={saving} disabled={loading || !result.summary.trim()}>
              {!saving && <Save className="h-4 w-4" aria-hidden />} Save summary
            </Button>
            <span className="text-xs text-muted">After saving you can turn it into flashcards.</span>
          </div>
        </div>
      )}
    </div>
  );
}
