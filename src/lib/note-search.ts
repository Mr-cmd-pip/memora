/**
 * Note search: every word must appear somewhere in the note (title, description, subject, tags or
 * text). Results are ranked by where the words appear, and get a snippet around the first match.
 * Client-safe; the database query that narrows candidates lives in the notes page.
 */

export const MAX_TERMS = 8;

/** Words to look for: lower-cased, deduplicated, quotes kept together ("cell wall"). */
export function searchTerms(query: string): string[] {
  const terms: string[] = [];
  for (const m of query.matchAll(/"([^"]+)"|(\S+)/g)) {
    const t = (m[1] ?? m[2] ?? "").trim().toLowerCase();
    if (t && !terms.includes(t)) terms.push(t);
  }
  return terms.slice(0, MAX_TERMS);
}

export type Searchable = { title: string; description: string; subject: string; tags: string[]; content: string };

const WEIGHTS = { title: 12, tag: 8, subject: 6, description: 4, content: 1 } as const;

/** Score a note for the terms (0 = not every term matched). */
export function scoreNote(n: Searchable, terms: string[]) {
  if (!terms.length) return 0;
  const title = n.title.toLowerCase();
  const desc = n.description.toLowerCase();
  const subject = n.subject.toLowerCase();
  const tags = n.tags.map((t) => t.toLowerCase());
  const content = n.content.toLowerCase();
  let score = 0;
  for (const t of terms) {
    let s = 0;
    if (title.includes(t)) s += WEIGHTS.title + (title === t ? 6 : title.startsWith(t) ? 3 : 0);
    if (tags.some((g) => g === t)) s += WEIGHTS.tag;
    else if (tags.some((g) => g.includes(t))) s += WEIGHTS.tag / 2;
    if (subject.includes(t)) s += WEIGHTS.subject;
    if (desc.includes(t)) s += WEIGHTS.description;
    if (content.includes(t)) s += WEIGHTS.content + Math.min(3, occurrences(content, t) / 4);
    if (s === 0) return 0;
    score += s;
  }
  return score;
}

function occurrences(hay: string, needle: string) {
  let n = 0;
  for (let i = hay.indexOf(needle); i !== -1 && n < 50; i = hay.indexOf(needle, i + needle.length)) n++;
  return n;
}

export type Snippet = { text: string; highlight: boolean }[];

/** ~160 characters of plain text around the first match, split into highlighted and plain parts. */
export function snippet(text: string, terms: string[], width = 160): Snippet {
  const plain = text.replace(/\s+/g, " ").trim();
  if (!plain) return [];
  const lower = plain.toLowerCase();
  let first = -1;
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i !== -1 && (first === -1 || i < first)) first = i;
  }
  let start = first === -1 ? 0 : Math.max(0, first - Math.floor(width / 3));
  if (start > 0) {
    const space = plain.indexOf(" ", start);
    if (space !== -1 && space < first) start = space + 1;
  }
  let end = Math.min(plain.length, start + width);
  if (end < plain.length) {
    const space = plain.lastIndexOf(" ", end);
    if (space > start + width / 2) end = space;
  }
  const slice = plain.slice(start, end);
  return [
    ...(start > 0 ? [{ text: "…", highlight: false }] : []),
    ...highlight(slice, terms),
    ...(end < plain.length ? [{ text: "…", highlight: false }] : []),
  ];
}

/** Split text into parts, marking every occurrence of any term. */
export function highlight(text: string, terms: string[]): Snippet {
  if (!terms.length || !text) return text ? [{ text, highlight: false }] : [];
  const lower = text.toLowerCase();
  const parts: Snippet = [];
  let i = 0;
  while (i < text.length) {
    let best = -1;
    let len = 0;
    for (const t of terms) {
      const at = lower.indexOf(t, i);
      if (at !== -1 && (best === -1 || at < best || (at === best && t.length > len))) {
        best = at;
        len = t.length;
      }
    }
    if (best === -1) {
      parts.push({ text: text.slice(i), highlight: false });
      break;
    }
    if (best > i) parts.push({ text: text.slice(i, best), highlight: false });
    parts.push({ text: text.slice(best, best + len), highlight: true });
    i = best + len;
  }
  return parts;
}
