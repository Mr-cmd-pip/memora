"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { JPEG_QUALITY, LOW_PAGE_CONFIDENCE, MAX_AI_PAGES, MAX_PAGE_BYTES, MIN_PAGE_CHARS, OCR_LONG_EDGE } from "@/lib/scan/limits";
import { ORIGINAL_LONG_EDGE, decodeToRaster, rasterToBlob, sha256Hex, shrinkForAi } from "@/lib/scan/browser";
import type { Processor } from "@/lib/scan/processor";
import type { PageRead, ScanPage } from "@/lib/scan/types";

type OcrReply = { ok: true; text: string; confidence: number; uncertain: { text: string; confidence: number }[] };
type AiReply = { ok: true; text: string; uncertain: string[]; readable: boolean; cached: boolean };

async function post<T>(url: string, blob: Blob, fields: Record<string, string>, signal: AbortSignal): Promise<T> {
  const body = new FormData();
  body.set("image", blob, "page.jpg");
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", body, signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
  const json = (await res.json().catch(() => null)) as ({ ok: boolean; error?: string } & Record<string, unknown>) | null;
  if (!res.ok || !json?.ok) throw new Error(json?.error ?? "We couldn't read that photo. Try again, or retake it in better light.");
  return json as unknown as T;
}

/** A page that was read but probably badly: low recognition confidence, or almost no text. */
export const needsAttention = (p: ScanPage) => !!p.read && p.read.source === "ocr" && ((p.read.confidence ?? 100) < LOW_PAGE_CONFIDENCE || p.read.text.trim().length < MIN_PAGE_CHARS);

/**
 * Reads pages one at a time: straighten and enhance, then recognise text on the server. AI reads happen only
 * when asked for, after the student has agreed to send the photo. Results are reused when two pages are the
 * same photo.
 */
export function useScanReader({
  pages,
  update,
  processor,
  askConsent,
}: {
  pages: ScanPage[];
  update: (id: string, patch: Partial<ScanPage>) => void;
  processor: Processor;
  askConsent: (count: number) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);
  const running = useRef(false);
  const latest = useRef(pages);
  useEffect(() => {
    latest.current = pages;
  }, [pages]);

  const prepare = useCallback(
    async (page: ScanPage): Promise<{ blob: Blob; sha: string }> => {
      if (page.processed) return page.processed;
      const raster = await decodeToRaster(page.original, ORIGINAL_LONG_EDGE);
      const out = await processor.render(raster, page.quad, page.enhance, OCR_LONG_EDGE);
      let blob = await rasterToBlob(out.raster, JPEG_QUALITY);
      for (const q of [0.7, 0.58, 0.45]) if (blob.size > MAX_PAGE_BYTES) blob = await rasterToBlob(out.raster, q);
      if (blob.size > MAX_PAGE_BYTES) throw new Error("This page is too detailed to send. Crop it closer and try again.");
      const processed = { blob, sha: await sha256Hex(blob) };
      update(page.id, { processed, sharp: out.sharp });
      return processed;
    },
    [processor, update],
  );

  const wrap = useCallback(async (job: (signal: AbortSignal) => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    const ctl = new AbortController();
    abort.current = ctl;
    setBusy(true);
    setError("");
    try {
      await job(ctl.signal);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      running.current = false;
      abort.current = null;
      setBusy(false);
      setStatus("");
    }
  }, []);

  /** Recognise text on every page that hasn't been read yet. */
  const readAll = useCallback(
    () =>
      wrap(async (signal) => {
        const done = new Map<string, PageRead>();
        for (const p of latest.current) if (p.read && p.processed) done.set(p.processed.sha, p.read);
        const todo = latest.current.filter((p) => !p.read);
        for (const [n, p] of todo.entries()) {
          const label = `page ${latest.current.findIndex((x) => x.id === p.id) + 1}`;
          setStatus(`Preparing ${label} (${n + 1} of ${todo.length})…`);
          const processed = await prepare(p);
          const same = done.get(processed.sha);
          if (same) {
            update(p.id, { read: same, note: "This looks like the same photo as an earlier page, so its text was reused." });
            continue;
          }
          setStatus(`Extracting text from ${label} (${n + 1} of ${todo.length})…`);
          const r = await post<OcrReply>("/api/scan/ocr", processed.blob, {}, signal);
          const read: PageRead = { text: r.text, source: "ocr", confidence: r.confidence, uncertain: r.uncertain.map((u) => u.text) };
          done.set(processed.sha, read);
          update(p.id, { read, note: undefined });
        }
      }),
    [prepare, update, wrap],
  );

  /** Read pages with an AI provider (after the student agrees). */
  const readWithAi = useCallback(
    async (ids: string[]) => {
      const chosen = latest.current.filter((p) => ids.includes(p.id)).slice(0, MAX_AI_PAGES);
      if (!chosen.length) return;
      if (!(await askConsent(chosen.length))) return;
      await wrap(async (signal) => {
        for (const [n, p] of chosen.entries()) {
          const label = `page ${latest.current.findIndex((x) => x.id === p.id) + 1}`;
          setStatus(`Preparing ${label}…`);
          const processed = await prepare(p);
          const small = await shrinkForAi(processed.blob);
          setStatus(`Reading ${label} with AI (${n + 1} of ${chosen.length})…`);
          const r = await post<AiReply>("/api/scan/read", small, { consent: "yes" }, signal);
          if (!r.readable) {
            update(p.id, { note: "The AI couldn't find readable study material in this photo. Try a closer, sharper photo." });
            continue;
          }
          update(p.id, { read: { text: r.text, source: "ai", confidence: null, uncertain: r.uncertain }, note: undefined });
        }
      });
    },
    [askConsent, prepare, update, wrap],
  );

  const stop = useCallback(() => abort.current?.abort(), []);
  return { busy, status, error, readAll, readWithAi, stop, prepare };
}
