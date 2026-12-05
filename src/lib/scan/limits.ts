/** Limits for camera scans, shared by the browser (so it can stop early) and the server (the real check). */

/** Pages in one scan. */
export const MAX_SCAN_PAGES = 20;
/** Largest page image the server accepts, after the browser has resized and re-encoded it. */
export const MAX_PAGE_BYTES = 1_500_000;
/** Longest side, in pixels, of a page sent for text recognition. Sharp enough for body text; small to upload. */
export const OCR_LONG_EDGE = 2000;
/** Longest side of a page sent to an AI provider. Providers downscale anyway; fewer pixels cost fewer tokens. */
export const AI_LONG_EDGE = 1536;
/** JPEG quality for both. */
export const JPEG_QUALITY = 0.82;
/** Most pages that can be read with AI in one scan (each is one provider request). */
export const MAX_AI_PAGES = 8;
/** Most text one scan can turn into a document or note. */
export const MAX_SCAN_CHARS = 200_000;
/** Recognition confidence (0–100) under which the page is flagged as hard to read. */
export const LOW_PAGE_CONFIDENCE = 60;
/** Less text than this on a page, and the reader is asked whether the photo is usable. */
export const MIN_PAGE_CHARS = 12;

export const PROCESS_MODES = ["original", "clean", "summary", "detailed", "flashcards", "quiz", "reviewer", "keyterms"] as const;
export type ProcessMode = (typeof PROCESS_MODES)[number];

export const PROCESS_OPTIONS: { id: ProcessMode; label: string; hint: string; ai: boolean }[] = [
  { id: "original", label: "Extract original text", hint: "Exactly what was read from the photos. No AI.", ai: false },
  { id: "clean", label: "Clean and format", hint: "Fix line breaks and headings, keep every idea.", ai: true },
  { id: "summary", label: "Summarize", hint: "Short study notes.", ai: true },
  { id: "detailed", label: "Detailed notes", hint: "Structured explanations of each topic.", ai: true },
  { id: "flashcards", label: "Generate flashcards", hint: "Question-and-answer cards in AI Studio.", ai: true },
  { id: "quiz", label: "Generate quiz", hint: "Practice questions in AI Studio.", ai: true },
  { id: "reviewer", label: "Create reviewer", hint: "An organized study guide.", ai: true },
  { id: "keyterms", label: "Extract key terms", hint: "Terms and their definitions.", ai: true },
];
