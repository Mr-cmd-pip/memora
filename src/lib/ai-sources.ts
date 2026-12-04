import "server-only";
import { db } from "./db";
import { readableNote } from "./community";
import { textHash } from "./note-text";
import { formatOf, unitOf, type DocFormat, type DocUnit } from "./document-formats";
import { cleanSetting, MAX_TOPIC_CHARS } from "./ai/options";

export type SourceKind = "note" | "document" | "summary";
export type SourceRef = { kind: SourceKind; id: string };

export function parseSourceRef(raw: unknown): SourceRef | null {
  if (typeof raw !== "string") return null;
  const m = /^(note|document|summary):([A-Za-z0-9_-]{1,64})$/.exec(raw);
  return m ? { kind: m[1] as SourceKind, id: m[2]! } : null;
}

export type LoadedSource = {
  ref: string;
  kind: SourceKind;
  id: string;
  title: string;
  subject: string;
  /** For documents: extracted text per page, slide or section. */
  pages: string[] | null;
  /** For documents: a label per page ("Page 3", "Slide 2 · Title", "notes.md › Heading"). */
  labels: string[] | null;
  format: DocFormat | null;
  /** Whole text (all pages joined). */
  text: string;
  /** Where to go back to. */
  href: string;
  /** True when the material belongs to someone else (a public note). */
  foreign: boolean;
  unit: DocUnit;
  /** For notes: the Markdown body alone (selections are offsets into it). */
  content?: string;
};

export type KeyTerm = { term: string; definition: string };

export function parseJsonArray<T>(raw: string): T[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function summaryText(s: { summary: string; keyPoints: string; keyTerms: string }) {
  const points = parseJsonArray<string>(s.keyPoints);
  const terms = parseJsonArray<KeyTerm>(s.keyTerms);
  return [
    s.summary,
    points.length ? "Key points:\n" + points.map((p) => `- ${p}`).join("\n") : "",
    terms.length ? "Key terms:\n" + terms.map((t) => `- ${t.term}: ${t.definition}`).join("\n") : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Load source material the user is allowed to read: their own or public notes,
 * their own uploaded documents and saved summaries. Returns null if not found or not allowed.
 */
export async function loadSource(userId: string, ref: SourceRef): Promise<LoadedSource | null> {
  const key = `${ref.kind}:${ref.id}`;
  if (ref.kind === "note") {
    const note = await db.note.findFirst({
      where: readableNote(ref.id, userId),
      select: { id: true, userId: true, title: true, description: true, subject: true, content: true },
    });
    if (!note) return null;
    const own = note.userId === userId;
    const text = [note.description, note.content].filter((s) => s.trim()).join("\n\n");
    return {
      ref: key,
      kind: "note",
      id: note.id,
      title: note.title || "Untitled note",
      subject: note.subject,
      pages: null,
      labels: null,
      format: null,
      text,
      href: own ? `/notes/${note.id}` : `/n/${note.id}`,
      foreign: !own,
      unit: "page",
      content: note.content,
    };
  }
  if (ref.kind === "document") {
    const doc = await db.document.findFirst({ where: { id: ref.id, userId } });
    if (!doc) return null;
    const pages = parseJsonArray<string>(doc.pages).map(String);
    const labels = parseJsonArray<string>(doc.chunks).map(String);
    const format = formatOf(doc);
    return {
      ref: key,
      kind: "document",
      id: doc.id,
      title: doc.filename,
      subject: "",
      pages,
      labels: labels.length === pages.length ? labels : pages.map((_, i) => `${format === "pdf" ? "Page" : "Section"} ${i + 1}`),
      format,
      text: pages.join("\n\n"),
      href: `/ai/documents/${doc.id}`,
      foreign: false,
      unit: unitOf(format),
    };
  }
  const s = await db.noteSummary.findFirst({
    where: { id: ref.id, userId },
    select: { id: true, sourceTitle: true, summary: true, keyPoints: true, keyTerms: true, note: { select: { subject: true } } },
  });
  if (!s) return null;
  return {
    ref: key,
    kind: "summary",
    id: s.id,
    title: `Summary of ${s.sourceTitle}`,
    subject: s.note?.subject ?? "",
    pages: null,
    labels: null,
    format: null,
    text: summaryText(s),
    href: `/ai/summaries/${s.id}`,
    foreign: false,
    unit: "page",
  };
}

/** What the client needs to know about a source (never more text than necessary). */
export function toSourceInfo(src: LoadedSource) {
  return {
    ref: src.ref,
    kind: src.kind,
    title: src.title,
    subject: src.subject,
    href: src.href,
    foreign: src.foreign,
    charCount: src.text.trim().length,
    pageChars: src.pages && src.pages.length > 0 ? src.pages.map((p) => p.length) : null,
    labels: src.pages && src.pages.length > 0 ? src.labels : null,
    format: src.format,
    unit: src.unit,
    topics: suggestTopics(src),
  };
}

/**
 * Topic suggestions from the material's own structure: headings in notes, section and slide
 * titles in documents. They come from the material, so they're cleaned like any user setting
 * (and fenced again when sent to the AI).
 */
export function suggestTopics(src: Pick<LoadedSource, "labels" | "content" | "text" | "kind">, max = 12): string[] {
  const raw: string[] = [];
  if (src.labels) {
    for (const l of src.labels) {
      const last = l.split(" › ").at(-1)!;
      const slide = /^Slide \d+ · (.+)$/.exec(last);
      if (slide) raw.push(slide[1]!);
      else if (!/^(Page|Section|Slide) \d+$/.test(last) && !/\.(png|jpe?g|webp)( \(\d+\))?$/i.test(last)) raw.push(last.replace(/ \(\d+\)$/, ""));
    }
  } else {
    for (const m of (src.content ?? src.text).matchAll(/^#{1,3}\s+(.+?)\s*#*$/gm)) raw.push(m[1]!);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const t = cleanSetting(r.replace(/[*_[\]]/g, ""), MAX_TOPIC_CHARS);
    if (t.length < 2 || t.length > 60 || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** The text for a page range (1-based, inclusive) of a document, or the whole source. */
export function sourceSlice(src: LoadedSource, from?: number, to?: number) {
  return pageSlice(src, from, to).pages?.join("\n\n") ?? src.text;
}

/** The pages and labels for a page range (1-based, inclusive), or all of them. */
export function pageSlice(src: LoadedSource, from?: number, to?: number): { pages: string[] | null; labels: string[] | null } {
  if (!src.pages) return { pages: null, labels: null };
  if (from === undefined || to === undefined) return { pages: src.pages, labels: src.labels };
  const a = Math.max(1, Math.min(from, src.pages.length));
  const b = Math.max(a, Math.min(to, src.pages.length));
  return { pages: src.pages.slice(a - 1, b), labels: src.labels?.slice(a - 1, b) ?? null };
}

export type Selection = { from: number; to: number; hash: string };

/** Parse a text selection (character offsets into a note's content) from search params or input. */
export function parseSelection(from: unknown, to: unknown, hash: unknown): Selection | null {
  const a = Number(from);
  const b = Number(to);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b <= a || b - a > 200_000) return null;
  if (typeof hash !== "string" || !/^[0-9a-z]{1,8}$/.test(hash)) return null;
  return { from: a, to: b, hash };
}

/**
 * The selected part of a note, or null when the note has changed since the text was selected
 * (the fingerprint no longer matches).
 */
export function selectionText(src: LoadedSource, sel: Selection) {
  if (src.kind !== "note" || src.content === undefined) return null;
  const text = src.content.slice(sel.from, sel.to);
  return text.trim() && textHash(text) === sel.hash ? text : null;
}
