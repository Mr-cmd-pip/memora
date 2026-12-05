import { cn } from "@/lib/utils";

/**
 * A small dependency-free column chart (server-rendered HTML).
 * One or two stacked series; thin columns (max 24px) with 4px rounded tops on a shared baseline,
 * a 2px surface gap between stacked segments, hairline gridlines, a hover tooltip per column,
 * a direct label on the peak, and a visually hidden table for screen readers.
 */
export type Series = { key: string; label: string; color: string };
export type Column = { label: string; sublabel?: string; values: Record<string, number>; highlight?: boolean };

function niceMax(v: number) {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

export function ColumnChart({
  title,
  series,
  columns,
  height = 160,
  unit = "",
  labelEvery = 1,
}: {
  title: string;
  series: Series[];
  columns: Column[];
  height?: number;
  unit?: string;
  /** Show every nth x-axis label (to avoid crowding). */
  labelEvery?: number;
}) {
  const totals = columns.map((c) => series.reduce((n, s) => n + (c.values[s.key] ?? 0), 0));
  const peak = Math.max(...totals, 0);
  const max = niceMax(peak);
  const peakIndex = peak > 0 ? totals.lastIndexOf(peak) : -1;
  const ticks = [0, max / 2, max];
  const fmt = (n: number) => n.toLocaleString("en-US");

  return (
    <figure className="w-full">
      {series.length > 1 && (
        <figcaption className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}
            </span>
          ))}
        </figcaption>
      )}
      <div className="flex gap-2" aria-hidden>
        <div className="flex flex-col justify-between text-right text-2xs text-muted tabular-nums" style={{ height }}>
          {[...ticks].reverse().map((t) => (
            <span key={t} className="-translate-y-1/2 leading-none first:translate-y-0 last:-translate-y-full">
              {fmt(t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="absolute inset-x-0 top-0 flex flex-col justify-between" style={{ height }}>
            {ticks.map((t) => (
              <div key={t} className="h-px bg-line" />
            ))}
          </div>
          <div className="relative flex items-end" style={{ height }}>
            {columns.map((c, i) => {
              const total = totals[i]!;
              return (
                <div key={i} className="group relative flex h-full flex-1 items-end justify-center">
                  <div className="flex w-full max-w-6 flex-col-reverse gap-[2px]" style={{ height: `${(total / max) * 100}%` }}>
                    {series.map((s, si) => {
                      const v = c.values[s.key] ?? 0;
                      if (!v) return null;
                      const isTop = series.slice(si + 1).every((x) => !(c.values[x.key] ?? 0));
                      return (
                        <div
                          key={s.key}
                          className={cn("w-full min-h-[2px]", isTop && "rounded-t", c.highlight === false && "opacity-60")}
                          style={{ flexGrow: v, flexBasis: 0, background: s.color }}
                        />
                      );
                    })}
                  </div>
                  {i === peakIndex && total > 0 && (
                    <span
                      className="pointer-events-none absolute text-2xs font-medium text-ink tabular-nums group-hover:invisible"
                      style={{ bottom: `calc(${(total / max) * 100}% + 2px)` }}
                    >
                      {fmt(total)}
                    </span>
                  )}
                  <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden min-w-28 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md group-hover:block">
                    <p className="font-medium text-ink">{c.sublabel ?? c.label}</p>
                    {series.map((s) => (
                      <p key={s.key} className="flex items-center gap-1.5 text-ink-soft">
                        <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                        {s.label}: <span className="ml-auto font-medium tabular-nums">{fmt(c.values[s.key] ?? 0)}{unit}</span>
                      </p>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex">
            {columns.map((c, i) => (
              <span key={i} className="flex-1 truncate text-center text-2xs text-muted">
                {i % labelEvery === 0 || i === columns.length - 1 ? c.label : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="sr-only">
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {series.map((s) => (
              <th key={s.key} scope="col">{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {columns.map((c, i) => (
            <tr key={i}>
              <th scope="row">{c.sublabel ?? c.label}</th>
              {series.map((s) => (
                <td key={s.key}>{fmt(c.values[s.key] ?? 0)}{unit}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}

/** A horizontal accuracy meter: correct vs incorrect share, with numbers always shown as text. */
export function AccuracyBar({ correct, incorrect }: { correct: number; incorrect: number }) {
  const total = correct + incorrect;
  if (!total) return <div className="h-2 rounded-full bg-sunken" />;
  return (
    <div className="flex h-2 gap-[2px] overflow-hidden rounded-full bg-sunken" aria-hidden>
      {correct > 0 && <div style={{ flexGrow: correct, background: CORRECT }} />}
      {incorrect > 0 && <div style={{ flexGrow: incorrect, background: INCORRECT }} />}
    </div>
  );
}

// Chart colours are tokens, so they follow the light/dark scheme (see globals.css).
export const CORRECT = "var(--color-chart-correct)";
export const INCORRECT = "var(--color-chart-incorrect)";
