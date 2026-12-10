/**
 * Rule-based cleanup of recognised text: no model, no network. Corrections are conservative: a word is only
 * changed when the recogniser was unsure of it, it is not already a word, and exactly one dictionary word
 * is clearly the closest. Everything else is kept as read and flagged, never invented.
 */

export type OcrWord = { text: string; conf: number };
export type OcrLine = OcrWord[];

/** Words at or above this confidence are left alone, even if the dictionary doesn't know them. */
export const TRUST_ABOVE = 82;
/** Below this the recogniser is mostly guessing: a close dictionary match is not trusted either. */
export const GUESS_BELOW = 38;

export type Fix = { from: string; to: string };
export type Cleaned = {
  text: string;
  /** What the recogniser produced, one line per row, before any change. */
  raw: string;
  fixes: Fix[];
  /** Words kept as read that the reader should check against the page. */
  uncertain: string[];
  /** Lines too garbled to keep, replaced by UNCLEAR in `text` (still present in `raw`). */
  unclear: number;
};

export type Dictionary = {
  has(word: string): boolean;
  /** Words of length n, for candidate search. */
  ofLength(n: number): readonly string[];
};

/** Index a word list. Words of one or two letters are the usual small words; the list holds 3+. */
export function makeDictionary(words: readonly string[], extra: readonly string[] = []): Dictionary {
  const set = new Set<string>(["a", "i", "an", "am", "as", "at", "be", "by", "do", "go", "he", "if", "in", "is", "it", "me", "my", "no", "of", "on", "or", "so", "to", "up", "us", "we"]);
  const byLen = new Map<number, string[]>();
  for (const w of [...words, ...extra.map((x) => x.toLowerCase())]) {
    if (set.has(w)) continue;
    set.add(w);
    let b = byLen.get(w.length);
    if (!b) byLen.set(w.length, (b = []));
    b.push(w);
  }
  // The list has base forms only, so accept a word whose plain suffix-stripped form is listed.
  const has = (w: string): boolean => {
    if (set.has(w)) return true;
    for (const [suffix, back] of SUFFIXES) {
      if (w.length > suffix.length + 2 && w.endsWith(suffix) && set.has(w.slice(0, -suffix.length) + back)) return true;
    }
    // Doubled consonant before -ed/-ing/-er (stopped, running).
    const m = /^(.{3,}?)(\p{L})\2(ed|ing|er|ers)$/u.exec(w);
    return !!m && set.has(m[1]! + m[2]!);
  };
  return { has, ofLength: (n) => byLen.get(n) ?? [] };
}

/** [suffix, what to add back to the remaining stem]. */
const SUFFIXES: readonly (readonly [string, string])[] = [
  ["s", ""], ["es", ""], ["ies", "y"], ["ed", ""], ["ed", "e"], ["d", ""], ["ing", ""], ["ing", "e"], ["ly", ""], ["er", ""], ["ers", ""], ["ment", ""], ["ments", ""], ["ness", ""], ["men", "man"],
];

/* ---------- distance ---------- */

/** Letters handwriting recognition commonly swaps. Swapping one of these pairs costs less than any other change. */
const CONFUSED: Record<string, string> = {
  o: "0qcea", "0": "o", l: "1iIt", "1": "li", i: "l1jt", e: "co", c: "eo", u: "vn", v: "uy", n: "hur", h: "nb", b: "h6", a: "oe", s: "5z", "5": "s", t: "fl", f: "t", g: "9q", q: "g9", r: "n", m: "n", d: "a", p: "9", y: "v", z: "2",
};
const near = (a: string, b: string) => CONFUSED[a]?.includes(b) || CONFUSED[b]?.includes(a);

/**
 * Edit distance where a look-alike swap costs 0.5 and every other edit costs 1. Gives up early (returns
 * more than `limit`) once the result can't be within it.
 */
export function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const sub = a[i - 1] === b[j - 1] ? 0 : near(a[i - 1]!, b[j - 1]!) ? 0.5 : 1;
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + sub);
      cur[j] = v;
      if (v < low) low = v;
    }
    if (low > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Closest dictionary word, also trying the word without a common ending (then putting the ending back). */
export function closest(word: string, dict: Dictionary): string | null {
  const whole = closestBase(word, dict);
  if (whole) return whole;
  for (const [suffix] of SUFFIXES) {
    if (word.length < suffix.length + 4 || !word.endsWith(suffix)) continue;
    const base = closestBase(word.slice(0, -suffix.length), dict);
    if (base && dict.has(base + suffix)) return base + suffix;
  }
  return null;
}

/** Closest dictionary word, but only if it is clearly the single best one within the allowed distance. */
function closestBase(word: string, dict: Dictionary): string | null {
  const n = word.length;
  // Short words have too many near neighbours (and the list has obscure ones), so they are never auto-corrected.
  if (n < 5) return null;
  const limit = n <= 7 ? 1.5 : 2.5;
  let best = Infinity;
  let pick: string | null = null;
  let second = Infinity;
  for (let len = n - 2; len <= n + 2; len++) {
    for (const cand of dict.ofLength(len)) {
      // Real misreads keep the first letter or swap it for a look-alike; anything else is a different word.
      if (cand[0] !== word[0] && !near(cand[0]!, word[0]!)) continue;
      const d = distance(word, cand, Math.min(limit, second));
      if (d > limit) continue;
      if (d < best) {
        second = best;
        best = d;
        pick = cand;
      } else if (d < second) second = d;
    }
  }
  // Tied or nearly tied candidates mean the evidence doesn't pick one: leave the word alone.
  return pick && second - best >= 0.5 ? pick : null;
}

/* ---------- words and lines ---------- */

const matchCase = (orig: string, fix: string) => {
  if (orig.length > 1 && orig === orig.toUpperCase()) return fix.toUpperCase();
  if (orig[0] === orig[0]!.toUpperCase() && orig[0] !== orig[0]!.toLowerCase()) return fix[0]!.toUpperCase() + fix.slice(1);
  return fix;
};

const CORE = /^([^\p{L}\p{N}]*)([\p{L}\p{N}'’]+)([^\p{L}\p{N}]*)$/u;

type Opts = { dict: Dictionary };

/** Correct one token. Returns the text to keep, whether it was changed, and whether it needs checking. */
function fixWord(w: OcrWord, { dict }: Opts): { text: string; fixed: boolean; unsure: boolean } {
  const m = CORE.exec(w.text);
  if (!m) return { text: w.text, fixed: false, unsure: false };
  const [, pre, core, post] = m as unknown as [string, string, string, string];
  const lower = core.toLowerCase().replace(/’/g, "'");
  const stem = lower.replace(/'(s|t|re|ll|ve|d)$/, "");
  if (/\d/.test(core) && !/\p{L}/u.test(core)) return { text: w.text, fixed: false, unsure: false }; // plain numbers
  if (dict.has(stem) || stem.length < 3) return { text: w.text, fixed: false, unsure: w.conf < GUESS_BELOW && stem.length > 1 };
  if (w.conf >= TRUST_ABOVE) return { text: w.text, fixed: false, unsure: false };
  if (w.conf >= GUESS_BELOW) {
    const hit = closest(stem, dict);
    if (hit) return { text: pre + matchCase(core, hit) + post, fixed: true, unsure: false };
  }
  return { text: w.text, fixed: false, unsure: true };
}

const BARE_SYMBOLS = /^[^\p{L}\p{N}]+$/u;

/** Drop noise tokens: stray symbols and lone letters the recogniser was unsure of. */
function isNoise(w: OcrWord, bullet: boolean) {
  const t = w.text.trim();
  if (!t) return true;
  if (BARE_SYMBOLS.test(t)) return w.conf < 70 && !(bullet && /^[•·*+\-–—]$/.test(t));
  return t.length === 1 && w.conf < 60 && !/^[aAiI0-9]$/.test(t);
}

const BULLET = /^[•·*+o°]\s|^[-–—]\s/;

export type Options = { dict: Dictionary };

/** Clean recognised lines and lay them out as markdown-like notes. */
export function cleanLines(lines: readonly OcrLine[], { dict }: Options): Cleaned {
  const raw = lines.map((l) => l.map((w) => w.text).join(" ")).join("\n");
  const fixes: Fix[] = [];
  const uncertain = new Set<string>();
  const out: string[] = [];
  let unclear = 0;
  for (const line of lines) {
    const words = line.filter((w, i) => !isNoise(w, i === 0));
    if (!words.length) continue;
    const results = words.map((w) => ({ w, r: fixWord(w, { dict }) }));
    // Two-letter hits ("be", "an") turn up in scribble by chance, so only longer words count as evidence.
    const known = results.filter(({ w, r }) => {
      const t = w.text.toLowerCase().replace(/[^\p{L}']/gu, "");
      return r.fixed || (t.length >= 3 && dict.has(t)) || /^\d+[.)]?$/.test(w.text);
    }).length;
    const meanConf = words.reduce((s, w) => s + w.conf, 0) / words.length;
    // A line of scribble: low confidence throughout and almost nothing that is a word.
    if (words.length >= 2 && meanConf < 45 && known / words.length < 0.25) {
      out.push("[unclear]");
      unclear++;
      continue;
    }
    for (const { w, r } of results) {
      if (r.fixed) fixes.push({ from: w.text, to: r.text });
      else if (r.unsure) uncertain.add(w.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));
    }
    out.push(results.map((x) => x.r.text).join(" "));
  }
  return { text: format(out), raw, fixes, uncertain: [...uncertain].filter(Boolean).slice(0, 60), unclear };
}

/**
 * Bullets to "- ", numbers to "1. ", shouting headings to "### Title", hyphen breaks joined, repeats dropped.
 * List items stay together; every other line is its own paragraph, because Markdown would otherwise run
 * a page of handwritten lines into one.
 */
export function format(lines: readonly string[]): string {
  const res: string[] = [];
  for (let line of lines) {
    line = line.replace(/\s+/g, " ").trim();
    if (!line) continue;
    if (line === res.at(-1)) continue;
    const num = /^\(?(\d{1,2})\s*[.)]+\s*(.*)$/.exec(line);
    if (BULLET.test(line)) line = "- " + line.replace(BULLET, "");
    else if (num && num[2]) line = `${num[1]}. ${num[2]}`;
    else if (/^\p{Lu}[\p{Lu}\s&'-]{5,}$/u.test(line) && line.split(" ").length <= 9 && /\p{L}{4}/u.test(line)) line = "### " + line.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
    const prev = res.at(-1);
    if (prev && /\p{L}-$/u.test(prev) && /^\p{Ll}/u.test(line)) res[res.length - 1] = prev.slice(0, -1) + line;
    else res.push(line);
  }
  const item = (l: string) => /^(- |\d+\. )/.test(l);
  return res.map((l, i) => (i === 0 ? l : (item(l) && item(res[i - 1]!) ? "\n" : "\n\n") + l)).join("");
}
