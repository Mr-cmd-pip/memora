import { createHash } from "node:crypto";
import { headingSections, removeBoilerplate, sections } from "../extract/text";
import { MAX_PARTS, PART_CHARS, SINGLE_REQUEST_CHARS } from "./budget";

/*
 * Splitting long material into parts that are each sent in their own AI request.
 * Parts follow the material's own structure (pages, slides, headings) and are packed up to
 * PART_CHARS, so each request carries a coherent stretch of material.
 */

export type Part = { label: string; text: string; hash: string };

/** Parts smaller than this are merged into the previous one. */
const MIN_PART_CHARS = 10_000;

const hash = (s: string) => createHash("sha256").update(s.toLowerCase().replace(/\s+/g, " ").trim()).digest("hex").slice(0, 32);

/** "Page 3" + "Page 9" → "Pages 3–9"; otherwise "first – last". */
function rangeLabel(first: string, last: string) {
  if (first === last) return first;
  const a = /^(Page|Slide|Section) (\d+)\b/.exec(first);
  const b = /^(Page|Slide|Section) (\d+)\b/.exec(last);
  if (a && b && a[1] === b[1]) return `${a[1]}s ${a[2]}–${b[2]}`;
  return `${first} – ${last}`;
}

type Unit = { label: string; text: string };

/**
 * The material as parts ready to send. Repeated headers/footers and duplicate paragraphs are
 * removed first (they waste tokens), and parts with identical text are sent only once.
 */
export function splitIntoParts(input: { text: string; pages?: string[] | null; labels?: string[] | null }): { parts: Part[]; removedChars: number } {
  let units: Unit[];
  let removedChars = 0;
  if (input.pages && input.pages.length) {
    const cleaned = removeBoilerplate(input.pages);
    removedChars = cleaned.removed;
    units = cleaned.pages.map((text, i) => ({ label: input.labels?.[i] || `Section ${i + 1}`, text }));
  } else {
    units = headingSections(input.text);
  }
  units = units.filter((u) => u.text.trim());

  const total = units.reduce((n, u) => n + u.text.length + 2, 0);
  if (total <= SINGLE_REQUEST_CHARS) {
    const text = units.map((u) => u.text).join("\n\n");
    return { parts: text.trim() ? [{ label: units.length ? rangeLabel(units[0]!.label, units.at(-1)!.label) : "All", text, hash: hash(text) }] : [], removedChars };
  }

  // Units larger than a part are split on paragraph boundaries.
  const pieces: Unit[] = units.flatMap((u) =>
    u.text.length > PART_CHARS ? sections(u.text, PART_CHARS).map((text, i) => ({ label: `${u.label} (${i + 1})`, text })) : [u],
  );
  const parts: Part[] = [];
  let cur: Unit[] = [];
  let size = 0;
  const flush = () => {
    if (!cur.length) return;
    const text = cur.map((u) => u.text).join("\n\n");
    parts.push({ label: rangeLabel(cur[0]!.label, cur.at(-1)!.label), text, hash: hash(text) });
    cur = [];
    size = 0;
  };
  for (const p of pieces) {
    if (size && size + p.text.length + 2 > PART_CHARS) flush();
    cur.push(p);
    size += p.text.length + 2;
  }
  // A small leftover would cost a whole request for a few cards (or be too short to use):
  // fold it into the previous part, which stays within the single-request limit.
  if (cur.length && parts.length && size < MIN_PART_CHARS && parts.at(-1)!.text.length + size <= SINGLE_REQUEST_CHARS) {
    const prev = parts.pop()!;
    const text = `${prev.text}\n\n${cur.map((u) => u.text).join("\n\n")}`;
    parts.push({ label: rangeLabel(prev.label.split(" – ")[0]!.replace(/^(Page|Slide|Section)s (\d+)–\d+$/, "$1 $2"), cur.at(-1)!.label), text, hash: hash(text) });
    cur = [];
    size = 0;
  }
  flush();

  const seen = new Set<string>();
  return { parts: parts.filter((p) => !seen.has(p.hash) && seen.add(p.hash)), removedChars };
}

/**
 * Share `count` cards across parts in proportion to their length (largest remainder), so long
 * parts get more cards. Every part gets at least one card when there are enough to go round;
 * otherwise the longest parts get one each and the rest none.
 */
export function allocateCards(count: number, sizes: number[]): number[] {
  const n = sizes.length;
  if (!n) return [];
  if (count < n) {
    const order = sizes.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0]);
    const out = new Array<number>(n).fill(0);
    for (const [, i] of order.slice(0, count)) out[i] = 1;
    return out;
  }
  const total = sizes.reduce((a, b) => a + b, 0) || 1;
  const spare = count - n;
  const exact = sizes.map((s) => (s / total) * spare);
  const out = exact.map((e) => 1 + Math.floor(e));
  let left = count - out.reduce((a, b) => a + b, 0);
  const byRemainder = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of byRemainder) {
    if (left <= 0) break;
    out[i]!++;
    left--;
  }
  return out;
}

export function tooManyParts(parts: Part[]) {
  return parts.length > MAX_PARTS;
}
