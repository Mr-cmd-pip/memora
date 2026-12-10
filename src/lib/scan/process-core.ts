import { detectDocument, exposure, renderPage, sharpness, type Enhance, type Quad, type Raster } from "./image-ops";
import { analyzeLayout, layerRaster } from "./layout";

/** The jobs the image worker does. The same function runs inline when a worker can't be started. */
export type WorkerRequest =
  | { id: number; op: "detect"; raster: Raster }
  | { id: number; op: "render"; raster: Raster; quad: Quad; enhance: Enhance; maxEdge: number }
  | { id: number; op: "layers"; raster: Raster };

export type DetectResult = { quad: Quad; found: boolean; sharp: number };
/** The page split into the main notes and the side notes, each with the other painted out. */
export type LayersResult = { main: Raster | null; side: Raster | null; ruled: number };
export type RenderResult = { raster: Raster; sharp: number; exposure: { dark: number; bright: number } };

export function handle(req: WorkerRequest): DetectResult | RenderResult | LayersResult {
  if (req.op === "detect") {
    const { quad, found } = detectDocument(req.raster);
    return { quad, found, sharp: sharpness(req.raster) };
  }
  if (req.op === "layers") {
    const layout = analyzeLayout(req.raster);
    return { main: layerRaster(req.raster, layout, "main"), side: layerRaster(req.raster, layout, "side"), ruled: layout.ruled };
  }
  return renderPage(req.raster, req.quad, req.enhance, req.maxEdge);
}

export { exposure };
