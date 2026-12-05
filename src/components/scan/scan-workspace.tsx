"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Card, EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { DEFAULT_ENHANCE, rotateQuad, rotateRaster } from "@/lib/scan/image-ops";
import { ORIGINAL_LONG_EDGE, checkUpload, decodeToRaster, normalizeImage, rasterToBlob, thumbnailUrl } from "@/lib/scan/browser";
import { MAX_SCAN_PAGES } from "@/lib/scan/limits";
import { Processor } from "@/lib/scan/processor";
import { newPageId, type ScanPage } from "@/lib/scan/types";
import { CameraCapture } from "./camera-capture";
import { PageStrip } from "./page-strip";
import { PageEditor } from "./page-editor";
import { ExtractStep } from "./extract-step";
import { ProcessStep } from "./process-step";
import { useAiConsent } from "./ai-consent";
import { useScanReader } from "./use-reader";

type Step = "capture" | "adjust" | "read" | "process";
const STEPS: { id: Step; label: string }[] = [
  { id: "capture", label: "Capture" },
  { id: "adjust", label: "Adjust" },
  { id: "read", label: "Read text" },
  { id: "process", label: "Make notes" },
];

export function ScanWorkspace() {
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [step, setStep] = useState<Step>("capture");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [retakeId, setRetakeId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [announce, setAnnounce] = useState("");
  const [defaultTitle] = useState(() => `Scanned notes · ${new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`);
  const discard = useDialog();
  const heading = useRef<HTMLHeadingElement>(null);

  // The worker only starts when first used, so creating the Processor here costs nothing.
  const [processor] = useState(() => new Processor());
  const consent = useAiConsent();

  const pagesRef = useRef(pages);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);
  useEffect(
    () => () => {
      processor.dispose();
      for (const p of pagesRef.current) URL.revokeObjectURL(p.thumb);
    },
    [processor],
  );

  // Photos are only on this device until saved: warn before the tab is closed with a scan in progress.
  useEffect(() => {
    if (!pages.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pages.length]);

  const update = useCallback((id: string, patch: Partial<ScanPage>) => setPages((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p))), []);
  const reader = useScanReader({ pages, update, processor, askConsent: consent.ask });

  const go = (s: Step) => {
    setStep(s);
    // Each step starts at the top, not wherever the last one was scrolled to.
    window.scrollTo({ top: 0 });
    // Move focus to the new step's heading so keyboard and screen reader users land at its start.
    setTimeout(() => heading.current?.focus(), 0);
  };

  /** Turn photos into pages: clean copy (upright, no metadata), best-guess page corners, thumbnail. */
  async function addImages(blobs: Blob[], rejected: string[] = []) {
    setAdding(true);
    const found: string[] = [...rejected];
    // Counted locally: state updates from earlier photos in this loop may not have rendered yet.
    let count = pagesRef.current.length;
    for (const blob of blobs) {
      const replacing = retakeId;
      if (!replacing && count >= MAX_SCAN_PAGES) {
        found.push(`A scan can have up to ${MAX_SCAN_PAGES} pages. Save this one, then start another.`);
        break;
      }
      try {
        const original = await normalizeImage(blob);
        const small = await decodeToRaster(original, 480);
        const detected = await processor.detect(small);
        const thumb = await thumbnailUrl(original);
        const base = { original, thumb, quad: detected.quad, detected: detected.found, enhance: DEFAULT_ENHANCE, sharp: null, processed: null, read: null, note: undefined };
        if (replacing) {
          const old = pagesRef.current.find((p) => p.id === replacing);
          if (old) URL.revokeObjectURL(old.thumb);
          update(replacing, base);
          setRetakeId(null);
          setActiveId(replacing);
          setAnnounce(`Page ${pagesRef.current.findIndex((p) => p.id === replacing) + 1} retaken`);
        } else {
          const id = newPageId();
          setPages((ps) => [...ps, { id, ...base }]);
          setActiveId(id);
          count++;
          setAnnounce(`Page ${count} captured`);
        }
      } catch (e) {
        found.push((e as Error).message || "That photo couldn't be processed.");
      }
    }
    setProblems(found);
    setAdding(false);
  }

  function onFiles(files: File[]) {
    const ok: File[] = [];
    const bad: string[] = [];
    for (const f of files) {
      const why = checkUpload(f);
      if (why) bad.push(why);
      else ok.push(f);
    }
    if (ok.length) void addImages(ok, bad);
    else setProblems(bad);
  }

  function move(id: string, by: -1 | 1) {
    setPages((ps) => {
      const i = ps.findIndex((p) => p.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= ps.length) return ps;
      const next = [...ps];
      [next[i], next[j]] = [next[j]!, next[i]!];
      setAnnounce(`Page moved to position ${j + 1} of ${ps.length}`);
      return next;
    });
  }
  function reorder(from: number, to: number) {
    setPages((ps) => {
      const next = [...ps];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m!);
      return next;
    });
    setAnnounce(`Page moved to position ${to + 1}`);
  }
  function remove(id: string) {
    const i = pagesRef.current.findIndex((p) => p.id === id);
    const gone = pagesRef.current[i];
    if (gone) URL.revokeObjectURL(gone.thumb);
    const left = pagesRef.current.filter((p) => p.id !== id);
    setPages(left);
    setActiveId(left[Math.min(i, left.length - 1)]?.id ?? null);
    if (retakeId === id) setRetakeId(null);
    if (!left.length) setStep("capture");
    setAnnounce(`Page ${i + 1} removed`);
  }
  function retake(id: string) {
    setRetakeId(id);
    go("capture");
  }

  async function rotate(id: string, turns: 1 | -1) {
    const p = pagesRef.current.find((x) => x.id === id);
    if (!p) return;
    const raster = await decodeToRaster(p.original, ORIGINAL_LONG_EDGE);
    const original = await rasterToBlob(rotateRaster(raster, turns), 0.9);
    const thumb = await thumbnailUrl(original);
    URL.revokeObjectURL(p.thumb);
    update(id, { original, thumb, quad: rotateQuad(p.quad, turns), processed: null, read: null });
  }

  /** A crop or filter change makes any earlier reading of the page out of date. */
  const edit = (id: string, patch: Partial<Pick<ScanPage, "quad" | "enhance" | "detected">>) => update(id, { ...patch, processed: null, read: null, note: undefined });

  const active = pages.find((p) => p.id === activeId) ?? pages[0] ?? null;
  const activeIndex = active ? pages.indexOf(active) : -1;
  const anyText = pages.some((p) => p.read?.text.trim());
  const stepIndex = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="space-y-6">
      <nav aria-label="Scan steps">
        <ol className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
          {STEPS.map((s, i) => {
            const reachable = i <= stepIndex;
            return (
              <li key={s.id} className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!reachable || reader.busy}
                  aria-current={s.id === step ? "step" : undefined}
                  onClick={() => go(s.id)}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-2 rounded-full px-3 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    s.id === step ? "bg-accent text-on-accent" : i < stepIndex ? "bg-accent-soft text-accent hover:brightness-95" : "bg-sunken text-muted",
                  )}
                >
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-black/10 text-xs" aria-hidden>
                    {i < stepIndex ? <Check className="h-3 w-3" /> : i + 1}
                  </span>
                  {s.label}
                </button>
                {i < STEPS.length - 1 && <span className="text-faint" aria-hidden>›</span>}
              </li>
            );
          })}
        </ol>
      </nav>

      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {problems.length > 0 && (
        <Alert tone="warning" live title="Some photos weren't added">
          <ul className="list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </Alert>
      )}

      {step === "capture" && (
        <section aria-labelledby="step-heading" className="space-y-5">
          <h2 id="step-heading" ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
            {retakeId ? `Retake page ${pages.findIndex((p) => p.id === retakeId) + 1}` : "Capture your pages"}
          </h2>
          {retakeId ? (
            <Alert tone="info" action={<Button size="sm" variant="secondary" onClick={() => setRetakeId(null)}>Cancel retake</Button>}>
              The next photo you take replaces page {pages.findIndex((p) => p.id === retakeId) + 1}.
            </Alert>
          ) : (
            <p className="text-sm text-muted">Lay the page flat in good light and fill the frame. Take one photo per page; you can add more after each.</p>
          )}
          <CameraCapture onCapture={(b) => void addImages([b])} onFiles={onFiles} pageCount={pages.length} maxPages={MAX_SCAN_PAGES} />
          {adding && <p role="status" className="text-sm text-muted">Preparing image…</p>}
          <PageStrip pages={pages} activeId={active?.id ?? null} onSelect={setActiveId} onMove={move} onReorder={reorder} onRemove={remove} onRetake={retake} />
          {!pages.length && !adding && (
            <EmptyState title="No pages yet" description="Turn on the camera and take a photo, or choose photos from your device. Handwritten notes, textbook pages, whiteboards and slides all work." />
          )}
          <div className="flex flex-wrap justify-between gap-2">
            {pages.length > 0 ? <Button variant="danger-ghost" onClick={discard.open}><Trash2 className="h-4 w-4" aria-hidden /> Discard scan</Button> : <span />}
            <Button onClick={() => { setActiveId(pages[0]?.id ?? null); go("adjust"); }} disabled={!pages.length || adding || !!retakeId}>
              Adjust pages <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </section>
      )}

      {step === "adjust" && active && (
        <section aria-labelledby="step-heading" className="space-y-5">
          <h2 id="step-heading" ref={heading} tabIndex={-1} className="sr-only">Adjust pages</h2>
          <PageStrip pages={pages} activeId={active.id} onSelect={setActiveId} onMove={move} onReorder={reorder} onRemove={remove} onRetake={retake} />
          <Card className="p-4 sm:p-5">
            {active.read && <Alert tone="info" className="mb-4">Changing the crop or filter reads this page again and replaces any edits you made to its text.</Alert>}
            <PageEditor
              key={active.id}
              page={active}
              index={activeIndex}
              processor={processor}
              onChange={(patch) => edit(active.id, patch)}
              onRotate={(t) => void rotate(active.id, t)}
              onMeasured={(sharp) => update(active.id, { sharp })}
            />
          </Card>
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="secondary" onClick={() => go("capture")}><ArrowLeft className="h-4 w-4" aria-hidden /> Add or retake pages</Button>
            <Button onClick={() => go("read")}>Read the text <ArrowRight className="h-4 w-4" aria-hidden /></Button>
          </div>
        </section>
      )}

      {step === "read" && (
        <section aria-labelledby="step-heading" className="space-y-5">
          <h2 id="step-heading" ref={heading} tabIndex={-1} className="sr-only">Read the text</h2>
          <ExtractStep pages={pages} reader={reader} onText={(id, text) => update(id, { read: { ...pagesRef.current.find((p) => p.id === id)!.read!, text } })} />
          <div className="flex flex-wrap justify-between gap-2">
            <Button variant="secondary" onClick={() => go("adjust")} disabled={reader.busy}><ArrowLeft className="h-4 w-4" aria-hidden /> Adjust pages</Button>
            <Button onClick={() => go("process")} disabled={reader.busy || !anyText}>Make notes <ArrowRight className="h-4 w-4" aria-hidden /></Button>
          </div>
        </section>
      )}

      {step === "process" && (
        <section aria-labelledby="step-heading" className="space-y-5">
          <h2 id="step-heading" ref={heading} tabIndex={-1} className="sr-only">Make notes</h2>
          <ProcessStep pages={pages} defaultTitle={defaultTitle} />
          <div><Button variant="secondary" onClick={() => go("read")}><ArrowLeft className="h-4 w-4" aria-hidden /> Back to the text</Button></div>
        </section>
      )}

      {consent.element}
      <Dialog
        control={discard}
        title="Discard this scan?"
        description="The photos and any text read from them will be removed from this device. Nothing has been saved."
        footer={
          <>
            <Button variant="secondary" onClick={discard.close}>Keep scanning</Button>
            <Button variant="danger" onClick={() => { for (const p of pagesRef.current) URL.revokeObjectURL(p.thumb); setPages([]); setActiveId(null); setRetakeId(null); setStep("capture"); discard.close(); }}>Discard</Button>
          </>
        }
      />
    </div>
  );
}

