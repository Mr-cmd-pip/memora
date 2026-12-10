/// <reference lib="webworker" />
import { handle, type WorkerRequest } from "./process-core";

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  try {
    const out = handle(e.data);
    const buffers = ["raster", "main", "side"].flatMap((k) => {
      const r = (out as unknown as Record<string, { data: Uint8ClampedArray } | null>)[k];
      return r ? [r.data.buffer] : [];
    });
    (self as DedicatedWorkerGlobalScope).postMessage({ id: e.data.id, ok: true, out }, buffers);
  } catch (err) {
    (self as DedicatedWorkerGlobalScope).postMessage({ id: e.data.id, ok: false, error: String((err as Error)?.message ?? err) });
  }
};
