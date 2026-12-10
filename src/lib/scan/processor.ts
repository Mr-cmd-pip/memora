import { handle, type DetectResult, type LayersResult, type RenderResult, type WorkerRequest } from "./process-core";
import type { Enhance, Quad, Raster } from "./image-ops";

type Pending = { resolve: (v: DetectResult | RenderResult | LayersResult) => void; reject: (e: Error) => void };
type Job = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

/**
 * Runs image processing in a Web Worker so the camera preview and buttons stay responsive. If a worker
 * can't be started (an old browser, or a policy that blocks it) the same code runs on the main thread.
 */
export class Processor {
  private worker: Worker | null = null;
  private broken = false;
  private seq = 0;
  private pending = new Map<number, Pending>();
  /** "worker" or "main", for tests and diagnostics. */
  mode: "worker" | "main" | "idle" = "idle";

  private start() {
    if (this.worker || this.broken) return;
    try {
      const w = new Worker(new URL("./scan.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; out?: DetectResult | RenderResult | LayersResult; error?: string }>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.ok && e.data.out) p.resolve(e.data.out);
        else p.reject(new Error(e.data.error ?? "Image processing failed"));
      };
      w.onerror = () => this.fail();
      this.worker = w;
      this.mode = "worker";
    } catch {
      this.fail();
    }
  }

  /** The worker couldn't run: finish pending jobs on the main thread and stop trying. */
  private fail() {
    this.broken = true;
    this.mode = "main";
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error("worker"));
    this.pending.clear();
  }

  private run<T extends DetectResult | RenderResult | LayersResult>(job: Job, copy: boolean): Promise<T> {
    this.start();
    if (!this.worker) {
      this.mode = "main";
      return new Promise((resolve, reject) => {
        // Yield first so the page can repaint before a long computation.
        setTimeout(() => {
          try {
            resolve(handle({ ...job, id: 0 } as WorkerRequest) as T);
          } catch (e) {
            reject(e as Error);
          }
        }, 0);
      });
    }
    const id = ++this.seq;
    const raster = job.raster;
    // Structured clone copies the pixels, so the caller keeps its raster for the next edit.
    const msg = { ...job, id, raster: copy ? { ...raster, data: raster.data.slice() } : raster } as WorkerRequest;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as Pending["resolve"], reject });
      this.worker!.postMessage(msg);
    }).catch((e: Error) => {
      // A worker that died mid-job: redo it here.
      if (e.message === "worker") return this.run<T>(job, false);
      throw e;
    });
  }

  detect(raster: Raster) {
    return this.run<DetectResult>({ op: "detect", raster }, true);
  }
  render(raster: Raster, quad: Quad, enhance: Enhance, maxEdge: number) {
    return this.run<RenderResult>({ op: "render", raster, quad, enhance, maxEdge }, true);
  }
  /** Split a rendered page into main-notes and side-notes images. */
  layers(raster: Raster) {
    return this.run<LayersResult>({ op: "layers", raster }, true);
  }
  dispose() {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error("closed"));
    this.pending.clear();
    this.mode = "idle";
  }
}
