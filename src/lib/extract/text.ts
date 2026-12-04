/*
 * Pure text helpers for extraction (no Node or server APIs, so tests can import them directly).
 */

/** Longest section a file is split into, so long material can be chosen and sent in parts. */
export const SECTION_CHARS = 4000;
/** Sections shorter than this are merged into the next one, so a page of tiny headings stays readable. */
const MIN_SECTION_CHARS = 600;

/**
 * Characters that are invisible when the text is shown but still reach the AI model: zero-width
 * spaces, bidirectional overrides and isolates, and Unicode "tag" characters (U+E0000–E007F),
 * which can carry hidden instructions. ZWJ/ZWNJ (U+200C/D) and LRM/RLM are kept: real scripts use them.
 */
const INVISIBLE = /[­᠎​‪-‮⁠-⁤⁦-⁩﻿￹-￻]|\udb40[\udc00-\udc7f]/g;

export function stripInvisible(s: string) {
  return s.replace(INVISIBLE, "");
}

/** Tidy extracted text: normalise line endings and whitespace, keep paragraphs, drop hidden characters. */
export function tidy(s: string) {
  return stripInvisible(s)
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Split text into sections of at most SECTION_CHARS on paragraph boundaries. */
export function sections(text: string, max = SECTION_CHARS) {
  const out: string[] = [];
  let cur = "";
  for (const para of text.split(/\n{2,}/)) {
    if (cur && cur.length + para.length + 2 > max) {
      out.push(cur);
      cur = "";
    }
    if (para.length > max) {
      for (let i = 0; i < para.length; i += max) out.push(para.slice(i, i + max));
      continue;
    }
    cur = cur ? `${cur}\n\n${para}` : para;
  }
  if (cur) out.push(cur);
  return out;
}

export type Section = { label: string; text: string };

const HEADING = /^(#{1,3})\s+(.+?)\s*#*$/;

/**
 * Split Markdown-style text into sections at headings (#, ##, ###), labelled by the heading.
 * Long sections are split further; very short ones are merged into the following section.
 */
export function headingSections(text: string, fallbackLabel = "Section"): Section[] {
  const raw: Section[] = [];
  let label = "";
  let buf: string[] = [];
  const flush = () => {
    const body = buf.join("\n").trim();
    if (body) raw.push({ label, text: body });
    buf = [];
  };
  for (const line of text.split("\n")) {
    const m = HEADING.exec(line);
    if (m) {
      flush();
      label = cleanLabel(m[2]!);
    }
    buf.push(line);
  }
  flush();

  // Merge short sections forward, keeping the first label.
  const merged: Section[] = [];
  for (const s of raw) {
    const prev = merged.at(-1);
    if (prev && prev.text.length < MIN_SECTION_CHARS && prev.text.length + s.text.length + 2 <= SECTION_CHARS) {
      prev.text = `${prev.text}\n\n${s.text}`;
      if (!prev.label) prev.label = s.label;
    } else merged.push({ ...s });
  }

  const out: Section[] = [];
  for (const s of merged) {
    const parts = s.text.length > SECTION_CHARS ? sections(s.text) : [s.text];
    parts.forEach((text, i) => out.push({ label: (s.label || fallbackLabel) + (parts.length > 1 ? ` (${i + 1})` : ""), text }));
  }
  return out;
}

/** A short single-line label from untrusted text. */
export function cleanLabel(s: string, max = 80) {
  const t = stripInvisible(s)
    .replace(/[*_`[\]<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Decode the XML/HTML entities that text extraction meets (named basics and numeric). */
export function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** True when XML declares a DTD or entities (used for "billion laughs" expansion attacks). */
export function hasDoctype(xml: string) {
  return /<!DOCTYPE|<!ENTITY/i.test(xml);
}

/**
 * Turn the simple HTML that mammoth produces into Markdown-ish text: headings keep a "#"
 * marker (so the text can be split into labelled sections), list items get "- ".
 */
export function htmlToText(html: string) {
  return decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level: string, inner: string) => `\n\n${"#".repeat(Math.min(3, Number(level)))} ${inner.replace(/<[^>]+>/g, "")}\n\n`)
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|table|ul|ol|blockquote)>/gi, "\n\n")
      .replace(/<\/t[dh]>/gi, " | ")
      .replace(/<[^>]+>/g, ""),
  );
}

/** Paragraph text from a PowerPoint (DrawingML) XML part: one line per <a:p>, runs joined. */
export function drawingMlText(xml: string) {
  const out: string[] = [];
  for (const [, para] of xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const text = [...para!.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/>/g)]
      .map((m) => (m[1] === undefined ? "\n" : decodeEntities(m[1])))
      .join("")
      .trim();
    if (text) out.push(text);
  }
  return out.join("\n");
}

/* ---------- repeated boilerplate ---------- */

/**
 * Remove lines that repeat on many pages (running headers, footers, "Page 3 of 40", course
 * codes) and duplicate paragraphs. They waste tokens and can dominate generated cards.
 * Only applies to material with several pages; returns the pages and how many characters were removed.
 */
export function removeBoilerplate(pages: string[]): { pages: string[]; removed: number } {
  if (pages.length < 4) return { pages, removed: 0 };
  // Short lines match with numbers ignored ("Page 3 of 40"); longer lines must repeat exactly,
  // so real sentences that differ only in a number are never removed.
  const key = (line: string) => {
    const k = line.toLowerCase().replace(/\s+/g, " ").trim();
    return k.length <= 40 ? k.replace(/\d+/g, "#") : k;
  };
  const counts = new Map<string, number>();
  for (const page of pages) {
    const seen = new Set<string>();
    for (const line of page.split("\n")) {
      const k = key(line);
      if (k.length < 3 || k.length > 120 || seen.has(k)) continue;
      seen.add(k);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.5));
  const repeated = new Set([...counts].filter(([, n]) => n >= threshold).map(([k]) => k));

  const seenParas = new Set<string>();
  let removed = 0;
  const out = pages.map((page) => {
    const kept = page
      .split("\n")
      .filter((line) => {
        if (repeated.has(key(line))) {
          removed += line.length + 1;
          return false;
        }
        return true;
      })
      .join("\n");
    return kept
      .split(/\n{2,}/)
      .filter((para) => {
        const k = para.toLowerCase().replace(/\s+/g, " ").trim();
        if (k.length < 40) return true;
        if (seenParas.has(k)) {
          removed += para.length + 2;
          return false;
        }
        seenParas.add(k);
        return true;
      })
      .join("\n\n")
      .trim();
  });
  return { pages: out, removed };
}

/* ---------- image headers ---------- */

export type ImageKind = "png" | "jpeg" | "webp";

/** Identify a supported image by its first bytes (never by its name). */
export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length > 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  return null;
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u16be = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!;
const u32be = (b: Uint8Array, at: number) => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
const u24le = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16);

/**
 * Width and height from the image header, read before decoding so a small file that claims a
 * huge canvas (a "pixel bomb") is rejected without allocating it. Null if the header is unreadable.
 */
export function imageSize(b: Uint8Array, kind: ImageKind): { width: number; height: number } | null {
  if (kind === "png") {
    if (b.length < 24 || ascii(b, 12, 4) !== "IHDR") return null;
    return { width: u32be(b, 16), height: u32be(b, 20) };
  }
  if (kind === "jpeg") {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      // Start-of-frame markers (baseline, progressive, …) carry the size; DHT/JPG/DAC don't.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
      }
      i += 2 + u16be(b, i + 2);
    }
    return null;
  }
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8X" && b.length >= 30) return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
  if (chunk === "VP8 " && b.length >= 30) return { width: (b[26]! | (b[27]! << 8)) & 0x3fff, height: (b[28]! | (b[29]! << 8)) & 0x3fff };
  if (chunk === "VP8L" && b.length >= 25) {
    const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return null;
}
