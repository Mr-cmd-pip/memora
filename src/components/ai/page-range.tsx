"use client";

import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export type SourceInfo = {
  ref: string;
  kind: "note" | "document" | "summary";
  title: string;
  subject: string;
  href: string;
  foreign: boolean;
  charCount: number;
  /** Characters per page/section, for documents. */
  pageChars: number[] | null;
  unit: "page" | "section";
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

/** Choose which pages (PDF) or sections (TXT) to send. Long documents must be processed in parts. */
export function PageRange({
  source,
  range,
  onChange,
  max,
  disabled,
}: {
  source: SourceInfo;
  range: Range;
  onChange: (r: Range) => void;
  max: number;
  disabled?: boolean;
}) {
  const total = source.pageChars?.length ?? 1;
  const chars = rangeChars(source, range);
  const over = chars > max;
  const unit = source.unit;
  const set = (patch: Partial<Range>) => {
    const next = { ...range, ...patch };
    next.from = Math.min(Math.max(1, next.from || 1), total);
    next.to = Math.min(Math.max(next.from, next.to || next.from), total);
    onChange(next);
  };
  return (
    <fieldset className="space-y-1.5" disabled={disabled}>
      <legend className="text-sm font-medium text-ink">{unit === "page" ? "Pages" : "Sections"}</legend>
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
      <p className={cn("text-xs", over ? "text-red-600" : "text-muted")} aria-live="polite">
        {chars.toLocaleString("en-US")} characters selected
        {over ? ` — over the ${max.toLocaleString("en-US")} limit. Select fewer ${unit}s.` : ` (limit ${max.toLocaleString("en-US")}).`}
      </p>
    </fieldset>
  );
}
