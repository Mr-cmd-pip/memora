/**
 * Text helpers for notes: plain-text extraction, word counts, reading time, file names and the
 * Markdown file format used for import and export. Client-safe (no server APIs).
 */

/** Average silent reading speed assumed for "min read" (words per minute). */
export const READING_WPM = 220;

/** Markdown → readable plain text (drops syntax, keeps words). */
export function plainText(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```\w*\n?/g, " ")) // keep code words, drop fences
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // images → alt text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links → text
    .replace(/<[^>]+>/g, " ") // html tags
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "") // block markers
    .replace(/\[[ xX]\]\s/g, "") // task boxes
    .replace(/[*_~`|]/g, " ") // inline markers, table pipes
    .replace(/^\s*-{3,}\s*$/gm, " ") // rules / table separators
    .replace(/\s+/g, " ")
    .trim();
}

let segmenter: Intl.Segmenter | null | undefined;

/** Words in a note. Uses Intl.Segmenter so Chinese or Japanese text isn't counted as one word. */
export function wordCount(md: string) {
  const text = plainText(md);
  if (!text) return 0;
  if (segmenter === undefined) segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;
  if (!segmenter) return text.split(/\s+/).filter(Boolean).length;
  let n = 0;
  for (const s of segmenter.segment(text)) if (s.isWordLike) n++;
  return n;
}

/** Whole minutes to read, at least 1 for any text. */
export function readingMinutes(words: number) {
  return words === 0 ? 0 : Math.max(1, Math.round(words / READING_WPM));
}

export function countLabel(words: number) {
  const mins = readingMinutes(words);
  return `${words.toLocaleString("en-US")} ${words === 1 ? "word" : "words"}${mins ? ` · ${mins} min read` : ""}`;
}

/** The excerpt stored with each note (lists never load the full content). */
export const excerptOf = (content: string) => content.slice(0, 600);

/** Short, stable fingerprint of a text (FNV-1a), to check a selection still matches the note. */
export function textHash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/* ------------------------------------------------------------------ file names */

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** A file or folder name that's safe on Windows, macOS and Linux. */
export function safeFileName(name: string, fallback = "Untitled") {
  const cleaned = name
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 80)
    .trim();
  if (!cleaned) return fallback;
  return RESERVED.test(cleaned) ? `${cleaned}_` : cleaned;
}

/** Makes names unique within a set (case-insensitive): "Notes", "Notes (2)", … */
export function uniqueName(name: string, taken: Set<string>, ext = "") {
  let candidate = `${name}${ext}`;
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) candidate = `${name} (${i})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

/* ------------------------------------------------------------------ Markdown files with front matter */

export type NoteFile = {
  title: string;
  description: string;
  subject: string;
  category: string;
  tags: string[];
  /** Folder path, outermost first. */
  folder: string[];
  content: string;
};

const quote = (v: string) => JSON.stringify(v); // valid YAML double-quoted scalar

/** A note as a Markdown file with YAML front matter. Every value is quoted. */
export function toMarkdownFile(n: NoteFile) {
  const lines = ["---", `title: ${quote(n.title)}`];
  if (n.description) lines.push(`description: ${quote(n.description)}`);
  if (n.subject) lines.push(`subject: ${quote(n.subject)}`);
  if (n.category) lines.push(`category: ${quote(n.category)}`);
  if (n.tags.length) lines.push(`tags: [${n.tags.map(quote).join(", ")}]`);
  if (n.folder.length) lines.push(`folder: ${quote(n.folder.join("/"))}`);
  lines.push("---", "", n.content);
  return lines.join("\n");
}

function unquote(raw: string) {
  const v = raw.trim();
  if (v.startsWith('"') && v.endsWith('"')) {
    try {
      return String(JSON.parse(v));
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return v;
}

function parseList(raw: string, following: string[]) {
  const v = raw.trim();
  if (v.startsWith("[") && v.endsWith("]")) {
    const inner = v.slice(1, -1);
    const items: string[] = [];
    let i = 0;
    while (i < inner.length) {
      while (i < inner.length && /[\s,]/.test(inner[i]!)) i++;
      if (i >= inner.length) break;
      const q = inner[i];
      if (q === '"' || q === "'") {
        let j = i + 1;
        while (j < inner.length) {
          if (q === '"' && inner[j] === "\\") j += 2;
          else if (inner[j] === q && q === "'" && inner[j + 1] === "'") j += 2;
          else if (inner[j] === q) break;
          else j++;
        }
        items.push(unquote(inner.slice(i, j + 1)));
        i = j + 1;
      } else {
        const j = inner.indexOf(",", i);
        items.push(inner.slice(i, j === -1 ? undefined : j).trim());
        i = j === -1 ? inner.length : j;
      }
    }
    return items.filter(Boolean);
  }
  if (!v) return following.map((l) => unquote(l.replace(/^\s*-\s*/, ""))).filter(Boolean);
  return v.split(",").map((t) => unquote(t)).filter(Boolean);
}

/**
 * Read a Markdown or text file. Front matter (title, description, subject, category, tags, folder)
 * is optional; without a title, the first "# heading" or the file name is used.
 */
export function parseMarkdownFile(text: string, fileName: string): NoteFile {
  const src = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const meta: Record<string, string> = {};
  const lists: Record<string, string[]> = {};
  let body = src;
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (fm) {
    body = src.slice(fm[0].length).replace(/^\n/, "");
    const lines = fm[1]!.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]!);
      if (!m) continue;
      const key = m[1]!.toLowerCase();
      const following: string[] = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1]!)) following.push(lines[++i]!);
      if (key === "tags") lists.tags = parseList(m[2]!, following);
      else meta[key] = unquote(m[2]!);
    }
  }
  const baseName = fileName.replace(/^.*[\\/]/, "").replace(/\.(md|markdown|txt)$/i, "");
  let title = meta.title?.trim() ?? "";
  if (!title) {
    const h1 = /^#\s+(.+)$/m.exec(body);
    title = (h1?.[1] ?? baseName).trim();
  }
  return {
    title: title.slice(0, 200),
    description: (meta.description ?? "").slice(0, 500),
    subject: (meta.subject ?? "").slice(0, 60),
    category: meta.category ?? "",
    tags: (lists.tags ?? []).map((t) => t.replace(/^#/, "").trim()).filter(Boolean),
    folder: (meta.folder ?? "").split("/").map((s) => s.trim()).filter(Boolean),
    content: body,
  };
}
