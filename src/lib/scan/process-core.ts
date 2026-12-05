import { detectDocument, exposure, renderPage, sharpness, type Enhance, type Quad, type Raster } from "./image-ops";

/** The jobs the image worker does. The same function runs inline when a worker can't be started. */
export type WorkerRequest =
  | { id: number; op: "detect"; raster: Raster }
  | { id: number; op: "render"; raster: Raster; quad: Quad; enhance: Enhance; maxEdge: number };

export type DetectResult = { quad: Quad; found: boolean; sharp: number };
export type RenderResult = { raster: Raster; sharp: number; exposure: { dark: number; bright: number } };

export function handle(req: WorkerRequest): DetectResult | RenderResult {
  if (req.op === "detect") {
    const { quad, found } = detectDocument(req.raster);
    return { quad, found, sharp: sharpness(req.raster) };
  }
  return renderPage(req.raster, req.quad, req.enhance, req.maxEdge);
}

export { exposure };
