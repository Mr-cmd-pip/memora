"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Crop, RotateCcw, RotateCw, ScanLine } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";
import {
  BLURRY_BELOW,
  FILTERS,
  FILTER_LABELS,
  FULL_QUAD,
  isValidQuad,
  type Enhance,
  type Filter,
  type Pt,
  type Quad,
  type Raster,
} from "@/lib/scan/image-ops";
import { decodeToRaster, rasterToBlob } from "@/lib/scan/browser";
import type { Processor } from "@/lib/scan/processor";
import type { ScanPage } from "@/lib/scan/types";

const CORNERS = [
  "top-left",
  "top-right",
  "bottom-right",
  "bottom-left",
] as const;
const PREVIEW_EDGE = 1000;

type Quality = { sharp: number; dark: number; bright: number } | null;

/**
 * Crop and enhance one page: four draggable corners (each also moves with the arrow keys), rotate,
 * a filter, brightness, contrast and shadow reduction, with a live preview of the straightened result.
 */
export function PageEditor({
  page,
  index,
  processor,
  onChange,
  onRotate,
  onMeasured,
}: {
  page: ScanPage;
  index: number;
  processor: Processor;
  onChange: (
    patch: Partial<Pick<ScanPage, "quad" | "enhance" | "detected">>,
  ) => void;
  onRotate: (turns: 1 | -1) => void;
  onMeasured: (sharp: number) => void;
}) {
  const raster = useRef<Raster | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [quality, setQuality] = useState<Quality>(null);
  const [view, setView] = useState<"crop" | "result">("crop");
  const [detectMsg, setDetectMsg] = useState("");
  const [drag, setDrag] = useState<number | null>(null);

  const src = useMemo(
    () => URL.createObjectURL(page.original),
    [page.original],
  );
  useEffect(() => () => URL.revokeObjectURL(src), [src]);

  // Decode a working copy of the original for live previews.
  useEffect(() => {
    let alive = true;
    raster.current = null;
    decodeToRaster(page.original, PREVIEW_EDGE)
      .then((r) => {
        if (!alive) return;
        raster.current = r;
        setLoadError("");
        setVersion((v) => v + 1);
      })
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [page.original]);

  // Re-render the straightened preview shortly after any change.
  const { quad, enhance } = page;
  useEffect(() => {
    const r = raster.current;
    if (!r) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const out = await processor.render(r, quad, enhance, 900);
        const blob = await rasterToBlob(out.raster, 0.8);
        if (!alive) return;
        setResult((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(blob);
        });
        setQuality({
          sharp: out.sharp,
          dark: out.exposure.dark,
          bright: out.exposure.bright,
        });
        onMeasured(out.sharp);
      } catch {
        /* a newer edit superseded this one, or the worker was closed */
      }
    }, 140);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // onMeasured is stable enough: it only stores a number.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, quad, enhance, processor]);
  useEffect(
    () => () => setResult((old) => (old && URL.revokeObjectURL(old), null)),
    [],
  );

  const setCorner = (i: number, p: Pt) => {
    const next = page.quad.map((c, k) => (k === i ? p : c)) as Quad;
    if (isValidQuad(next)) onChange({ quad: next, detected: false });
  };
  const pointFrom = (e: { clientX: number; clientY: number }): Pt => {
    const r = box.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    };
  };
  const onKey = (i: number, e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.03 : 0.006;
    const c = page.quad[i]!;
    const d = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[e.key];
    if (!d) return;
    e.preventDefault();
    setCorner(i, {
      x: Math.min(1, Math.max(0, c.x + d[0]!)),
      y: Math.min(1, Math.max(0, c.y + d[1]!)),
    });
  };

  async function detect() {
    const r = raster.current;
    if (!r) return;
    setDetectMsg("Looking for the page edges…");
    const out = await processor.detect(r);
    onChange({ quad: out.quad, detected: out.found });
    setDetectMsg(
      out.found
        ? "Found the page. Drag a corner if an edge is off."
        : "Couldn't find clear page edges. Drag the corners to fit the page.",
    );
  }

  const setEnhance = (patch: Partial<Enhance>) =>
    onChange({ enhance: { ...page.enhance, ...patch } });
  const pts = quad.map((p) => `${p.x * 100},${p.y * 100}`).join(" ");
  const blurry = quality !== null && quality.sharp < BLURRY_BELOW;
  const warnings = [
    blurry &&
      "This photo looks blurry. Retake it, holding the phone steady and letting it focus, for better text.",
    quality &&
      quality.dark > 0.5 &&
      "This photo is very dark. Add light or switch on the flashlight, then retake it.",
    quality &&
      quality.bright > 0.5 &&
      !page.enhance.shadows &&
      "Large bright areas can wash out text. Tilt the page to avoid glare.",
  ].filter(Boolean) as string[];

  return (
    <section aria-label={`Adjust page ${index + 1}`} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Page {index + 1}</h2>
        <div className="lg:hidden">
          <SegmentedControl
            name={`view-${page.id}`}
            legend="Show"
            value={view}
            onChange={setView}
            options={[
              { value: "crop", label: "Crop" },
              { value: "result", label: "Result" },
            ]}
          />
        </div>
      </div>

      {loadError && (
        <Alert tone="danger" live>
          {loadError}
        </Alert>
      )}
      {warnings.map((w) => (
        <Alert key={w} tone="warning">
          {w}
        </Alert>
      ))}

      <div className="grid gap-5 lg:grid-cols-2">
        <div className={cn(view === "crop" ? "" : "hidden lg:block")}>
          <p id={`${page.id}-crop-hint`} className="mb-2 text-sm text-muted">
            Drag the four corners to the corners of the page. With a keyboard,
            focus a corner and use the arrow keys (hold Shift for bigger steps).
          </p>
          {/* Padding keeps corner handles at the photo's edge inside the card instead of clipped by it. */}
          <div className="px-4 py-4">
            <div
              ref={box}
              className="relative mx-auto w-fit max-w-full select-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- a blob: URL of the student's own photo */}
              <img
                src={src}
                alt={`Your photo of page ${index + 1}, before cropping`}
                className="block max-h-[60dvh] max-w-full rounded-lg"
                draggable={false}
              />
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden
              >
                <path
                  fillRule="evenodd"
                  fill="rgba(0,0,0,0.45)"
                  d={`M0 0H100V100H0Z M${quad.map((p) => `${p.x * 100} ${p.y * 100}`).join("L")}Z`}
                />
                <polygon
                  points={pts}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
                <polygon
                  points={pts}
                  fill="none"
                  stroke="var(--color-accent, #2563eb)"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              {quad.map((p, i) => (
                <button
                  key={CORNERS[i]}
                  type="button"
                  aria-label={`Move ${CORNERS[i]} corner of page ${index + 1}`}
                  aria-describedby={`${page.id}-crop-hint`}
                  onKeyDown={(e) => onKey(i, e)}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setDrag(i);
                  }}
                  onPointerMove={(e) =>
                    drag === i && setCorner(i, pointFrom(e))
                  }
                  onPointerUp={() => setDrag(null)}
                  onPointerCancel={() => setDrag(null)}
                  style={{
                    left: `${p.x * 100}%`,
                    top: `${p.y * 100}%`,
                    touchAction: "none",
                  }}
                  className={cn(
                    "absolute grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 cursor-grab place-items-center rounded-full border-2 border-white bg-accent shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                    drag === i && "cursor-grabbing",
                  )}
                >
                  <span className="h-2 w-2 rounded-full bg-white" aria-hidden />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={cn(view === "result" ? "" : "hidden lg:block")}>
          <p className="mb-2 text-sm text-muted">What will be read:</p>
          <div className="mx-auto flex min-h-40 w-fit max-w-full items-center justify-center rounded-lg border border-line bg-sunken">
            {result ? (
              // eslint-disable-next-line @next/next/no-img-element -- a blob: URL of the student's own photo
              <img
                src={result}
                alt={`Page ${index + 1} after cropping and enhancing`}
                className="block max-h-[60dvh] max-w-full rounded-lg"
              />
            ) : (
              <p role="status" className="p-8 text-sm text-muted">
                Preparing image…
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => onRotate(-1)}>
          <RotateCcw className="h-4 w-4" aria-hidden /> Rotate left
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onRotate(1)}>
          <RotateCw className="h-4 w-4" aria-hidden /> Rotate right
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={detect}
          disabled={version === 0}
        >
          <ScanLine className="h-4 w-4" aria-hidden /> Detect page
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onChange({ quad: FULL_QUAD, detected: false })}
        >
          <Crop className="h-4 w-4" aria-hidden /> Use whole photo
        </Button>
      </div>
      <p className="min-h-5 text-sm text-muted" role="status">
        {detectMsg}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <p
            className="mb-1.5 text-sm font-medium text-ink-soft"
            id={`${page.id}-filter`}
          >
            Filter
          </p>
          <div className="-mx-1 max-w-full overflow-x-auto px-1 pb-1">
            <SegmentedControl<Filter>
              name={`filter-${page.id}`}
              legend="Filter"
              value={page.enhance.filter}
              onChange={(filter) => setEnhance({ filter })}
              options={FILTERS.map((f) => ({
                value: f,
                label: FILTER_LABELS[f],
              }))}
              className="whitespace-nowrap"
            />
          </div>
        </div>
        <label className="block text-sm">
          <span className="font-medium text-ink-soft">Brightness</span>
          <input
            type="range"
            min={-100}
            max={100}
            step={5}
            value={page.enhance.brightness}
            onChange={(e) => setEnhance({ brightness: Number(e.target.value) })}
            className="mt-1 block h-6 w-full accent-[var(--color-accent)]"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-ink-soft">
            Contrast{" "}
            {page.enhance.filter === "bw" && (
              <span className="font-normal text-muted">
                (not used in B&amp;W)
              </span>
            )}
          </span>
          <input
            type="range"
            min={-50}
            max={100}
            step={5}
            value={page.enhance.contrast}
            disabled={page.enhance.filter === "bw"}
            onChange={(e) => setEnhance({ contrast: Number(e.target.value) })}
            className="mt-1 block h-6 w-full accent-[var(--color-accent)] disabled:opacity-50"
          />
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <span className="relative grid h-6 w-6 shrink-0 place-items-center">
            <input
              type="checkbox"
              checked={page.enhance.shadows}
              onChange={(e) => setEnhance({ shadows: e.target.checked })}
              className="peer absolute inset-0 m-0 cursor-pointer opacity-0"
            />
            <span
              aria-hidden
              className="pointer-events-none grid h-5 w-5 place-items-center rounded border-2 border-faint bg-surface peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
            />
            <Check
              className="pointer-events-none absolute hidden h-3.5 w-3.5 text-on-accent peer-checked:block"
              aria-hidden
            />
          </span>
          <span className="font-medium text-ink-soft">
            Reduce shadows and uneven light
          </span>
        </label>
      </div>
    </section>
  );
}
