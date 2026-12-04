"use client";

import { inputClass } from "@/components/ui/field";
import { cn, pluralize } from "@/lib/utils";
import { estimateParts } from "@/lib/ai/budget";
import type { DocFormat, DocUnit } from "@/lib/document-formats";

export type SourceInfo = {
  ref: string;
  kind: "note" | "document" | "summary";
  title: string;
  subject: string;
  href: string;
  foreign: boolean;
  charCount: number;
  /** Characters per page/slide/section, for documents. */
  pageChars: number[] | null;
  /** A label per page/slide/section, for documents. */
  labels: string[] | null;
  format: DocFormat | null;
  unit: DocUnit;
  /** Topic suggestions from the material's headings. */
  topics: string[];
};

export type Range = { from: number; to: number };

/** The largest range starting at page 1 that fits within the limit (at least one page). */
export function defaultRange(pageChars: number[], max: number): Range {
  let total = 0;
  let to = 0;
  while (to < pageChars.length && total + pageChars[to]! + 2 <= max) total += pageChars[to++]! + 2;
  return { from: 1, to: Math.max(1, to) };
}

export function rangeChars(source: SourceInfo, range: Range | null) {
  if (!source.pageChars || !range) return source.charCount;
  return source.pageChars.slice(range.from - 1, range.to).reduce((n, c) => n + c + 2, 0);
}

/** "Slide 3 · Osmosis" → "3 · Osmosis"; "Page 4" → "4". */
const optionLabel = (label: string | undefined, i: number) => {
  if (!label) return String(i + 1);
  const m = /^(?:Page|Slide|Section) (\d+)(?: · (.+))?$/.exec(label);
  if (m) return m[2] ? `${m[1]} · ${m[2]}` : m[1]!;
  return `${i + 1} · ${label}`;
};

/**
 * Choose which pages, slides or sections to send. With `split`, long selections are sent in
 * several requests (shown as an estimate); otherwise `max` is a hard limit.
 */
export function PageRange({
  source,
  range,
  onChange,
  max,
  split = false,
  disabled,
}: {
  source: SourceInfo;
  range: Range;
  onChange: (r: Range) => void;
  max: number;
  split?: boolean;
  disabled?: boolean;
}) {
  const total = source.pageChars?.length ?? 1;
  const chars = rangeChars(source, range);
  const over = chars > max;
  const unit = source.unit;
  const parts = estimateParts(chars);
  const set = (patch: Partial<Range>) => {
    const next = { ...range, ...patch };
    next.from = Math.min(Math.max(1, next.from || 1), total);
    next.to = Math.min(Math.max(next.from, next.to || next.from), total);
    onChange(next);
  };
  const labelled = !!source.labels && source.labels.some((l, i) => optionLabel(l, i) !== String(i + 1));
  const plural = `${unit}s`;
  const legend = plural[0]!.toUpperCase() + plural.slice(1);

  return (
    <fieldset className="min-w-0 space-y-1.5" disabled={disabled}>
      <legend className="text-sm font-medium text-ink">{legend}</legend>
      {labelled ? (
        <div className="grid gap-2 text-sm">
          {(["from", "to"] as const).map((end) => (
            <label key={end} className="grid grid-cols-[2.5rem_1fr] items-center gap-2">
              <span className="text-muted">{end === "from" ? "From" : "To"}</span>
              <select
                value={range[end]}
                onChange={(e) => set({ [end]: Number(e.target.value) })}
                className={cn(inputClass, "h-9 min-w-0 truncate")}
              >
                {source.labels!.map((l, i) =>
                  end === "to" && i + 1 < range.from ? null : (
                    <option key={i} value={i + 1}>
                      {optionLabel(l, i)}
                    </option>
                  ),
                )}
              </select>
            </label>
          ))}
          <p className="text-xs text-muted">{pluralize(range.to - range.from + 1, unit)} of {total}</p>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm">
          <label className="sr-only" htmlFor="range-from">From {unit}</label>
          <input
            id="range-from"
            type="number"
            min={1}
            max={total}
            value={range.from}
            onChange={(e) => set({ from: Number(e.target.value) })}
            className={cn(inputClass, "h-9 w-20")}
          />
          <span className="text-muted">to</span>
          <label className="sr-only" htmlFor="range-to">To {unit}</label>
          <input
            id="range-to"
            type="number"
            min={range.from}
            max={total}
            value={range.to}
            onChange={(e) => set({ to: Number(e.target.value) })}
            className={cn(inputClass, "h-9 w-20")}
          />
          <span className="text-muted">of {total}</span>
        </div>
      )}
      <p className={cn("text-xs", over ? "text-danger" : "text-muted")} aria-live="polite">
        {chars.toLocaleString("en-US")} characters selected
        {over
          ? ` — over the ${max.toLocaleString("en-US")} limit. Select fewer ${plural}.`
          : split
            ? parts > 1
              ? `, sent in about ${parts} parts.`
              : "."
            : ` (limit ${max.toLocaleString("en-US")}).`}
      </p>
    </fieldset>
  );
}
