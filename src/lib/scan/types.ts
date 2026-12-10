import type { Enhance, Quad } from "./image-ops";

/** Text read from one page, and how it was read. */
export type PageRead = {
  text: string;
  source: "ocr" | "ai";
  /** Recognition confidence 0–100 for on-server reading; null for AI reads (providers don't report one). */
  confidence: number | null;
  /** Words the reader wasn't sure about, to check against the photo. */
  uncertain: string[];
  /** What the recogniser produced before cleanup, so the reader can compare. */
  raw?: string;
  /** Lines too garbled to keep, shown as [unclear] in the text. */
  unclear?: number;
  /** Set when the AI says the photo has no readable study material. */
  unreadable?: boolean;
};

export type ScanPage = {
  id: string;
  /** Upright, metadata-free original, resized to a working size. */
  original: Blob;
  thumb: string;
  quad: Quad;
  /** True when the corners came from automatic detection (false: whole frame or the student's own). */
  detected: boolean;
  enhance: Enhance;
  /** Sharpness score of the straightened page, once measured. */
  sharp: number | null;
  /** The straightened, enhanced photo that is read. Cleared whenever the crop or filter changes. */
  processed: { blob: Blob; sha: string; /** Main-notes and side-notes images for on-server reading, when the layout found both. */ layers?: { main: Blob | null; side: Blob | null } } | null;
  read: PageRead | null;
  /** A note shown on the page, e.g. that it duplicates an earlier page. */
  note?: string;
};

let counter = 0;
export const newPageId = () => `p${Date.now().toString(36)}${(counter++).toString(36)}`;
