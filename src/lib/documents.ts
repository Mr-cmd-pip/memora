import "server-only";
import { MAX_PDF_PAGES, MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE } from "./upload-limits";
import { ExtractError } from "./extract/errors";
import { createOcr, type Ocr } from "./extract/ocr";
import { ARCHIVE_LIMITS, OFFICE_LIMITS, readZip, type InflateBudget } from "./extract/zip";
import {
  drawingMlText,
  hasDoctype,
  headingSections,
  htmlToText,
  sections,
  sniffImage,
  tidy,
  type Section,
} from "./extract/text";
import { FORMAT_MIME, extensionOf, type DocFormat, type DocUnit } from "./document-formats";

export { ExtractError, MAX_PDF_PAGES, MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE };
export const MAX_STORED_CHARS = 1_000_000;
export const MAX_DOCUMENTS = 50;
export const UPLOADS_PER_HOUR = 20;
/** Most files read from one ZIP archive. */
export const MAX_ARCHIVE_FILES = 60;
/** Most bytes inflated for one upload, across an archive and every Office file inside it. */
const UPLOAD_INFLATE_BUDGET = 120 * 1024 * 1024;
/** Time allowed for reading one upload (archives stop adding files after this). */
const UPLOAD_DEADLINE_MS = 150_000;

export type Extracted = {
  format: DocFormat;
  mimeType: string;
  /** Text per page (PDF), slide (PowerPoint) or section (everything else). */
  pages: string[];
  /** A short label per page, e.g. "Page 3", "Slide 2 · Cell membrane" or "notes/week1.md › Mitosis". */
  labels: string[];
  unit: DocUnit;
  pageCount: number;
  charCount: number;
  /** True when some text came from recognising images. */
  ocr: boolean;
  /** Things the user should know: skipped files, uncertain text recognition. */
  warnings: string[];
};

/* ---------- signatures ---------- */

const startsWith = (b: Uint8Array, sig: number[]) => b.length >= sig.length && sig.every((v, i) => b[i] === v);
const isPdf = (b: Uint8Array) => startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const isZip = (b: Uint8Array) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06]);
/** OLE compound file: old Office formats, and also any password-protected modern Office file. */
const isOle = (b: Uint8Array) => startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** What a file really is, from its first bytes, for messages when the name disagrees. */
function describe(b: Uint8Array) {
  if (isPdf(b)) return "a PDF";
  if (isZip(b)) return "a ZIP archive (or a Word/PowerPoint file)";
  if (isOle(b)) return "an older Office file";
  if (sniffImage(b)) return "an image";
  return null;
}

/* ---------- per-format extraction ---------- */

type Ctx = { ocr: () => Promise<Ocr>; warnings: string[]; ocrUsed: boolean; budget: InflateBudget; deadline: number };
type FileResult = { sections: Section[]; unit: DocUnit; format: DocFormat };

async function pdf(bytes: Uint8Array): Promise<FileResult> {
  if (!isPdf(bytes)) throw new ExtractError(`This doesn't look like a valid PDF file${describe(bytes) ? ` (it looks like ${describe(bytes)})` : ""}.`);
  const { getDocumentProxy, extractText } = await import("unpdf");
  let doc;
  try {
    doc = await getDocumentProxy(bytes.slice()); // pdf.js takes ownership of (detaches) the buffer it is given
  } catch (e) {
    if ((e as { name?: string })?.name === "PasswordException") throw new ExtractError("This PDF is password-protected. Remove the password and try again.");
    throw new ExtractError("This PDF couldn't be read. It may be damaged.");
  }
  try {
    if (doc.numPages > MAX_PDF_PAGES) throw new ExtractError(`PDFs can have up to ${MAX_PDF_PAGES} pages (this one has ${doc.numPages}).`);
    const { text } = await extractText(doc, { mergePages: false });
    const pages = text.map(tidy);
    if (pages.reduce((n, p) => n + p.length, 0) < 20) {
      throw new ExtractError("No readable text was found. This PDF may be scanned pages; export the pages as images (PNG or JPEG) and upload those instead.");
    }
    return { format: "pdf", unit: "page", sections: pages.map((text, i) => ({ label: `Page ${i + 1}`, text })) };
  } finally {
    await doc.loadingTask.destroy().catch(() => {});
  }
}

function decodeText(bytes: Uint8Array) {
  const other = describe(bytes);
  if (other) throw new ExtractError(`This file is ${other}, not plain text.`);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ExtractError("This text file isn't valid UTF-8 text. Save it as UTF-8 and try again.");
  }
  if (text.includes("\u0000")) throw new ExtractError("This file contains binary data, not plain text.");
  return tidy(text.replace(/^﻿/, ""));
}

function txt(bytes: Uint8Array): FileResult {
  const text = decodeText(bytes);
  return { format: "txt", unit: "section", sections: sections(text).map((t, i) => ({ label: `Section ${i + 1}`, text: t })) };
}

function markdown(bytes: Uint8Array): FileResult {
  // YAML front matter is metadata, not study material.
  const text = decodeText(bytes).replace(/^---\n[\s\S]{0,4000}?\n---\n/, "");
  return { format: "md", unit: "section", sections: headingSections(text) };
}

/** Read the XML parts of an Office file with the archive guard (size, ratio, DTD checks). */
async function officeParts(bytes: Uint8Array, kind: "Word" | "PowerPoint", want: (name: string) => boolean, budget: InflateBudget) {
  if (isOle(bytes)) {
    throw new ExtractError(`This ${kind} file is password-protected or saved in an old format. Remove the password or save it as ${kind === "Word" ? ".docx" : ".pptx"}, then try again.`);
  }
  if (!isZip(bytes)) throw new ExtractError(`This doesn't look like a valid ${kind} file${describe(bytes) ? ` (it looks like ${describe(bytes)})` : ""}.`);
  const parts = new Map<string, string>();
  // Every entry is inflated through the guard, not just the .xml ones: the parser follows the
  // package's relationships, which can point at a part with any name. Once every part has been
  // inflated within the limits, the parser can't be made to inflate more than that.
  await readZip(
    bytes,
    OFFICE_LIMITS,
    async (info, read) => {
      if (info.directory) return;
      if (info.symlink || info.encrypted) throw new ExtractError(`This ${kind} file is password-protected or damaged.`);
      const data = await read();
      const head = new TextDecoder().decode(data.subarray(0, 64)).replace(/^\ufeff/, "").trimStart();
      if (!head.startsWith("<")) return; // binary part (images, fonts)
      const xml = new TextDecoder().decode(data);
      // DTDs enable entity-expansion attacks; Office never needs them.
      if (hasDoctype(xml)) throw new ExtractError(`This ${kind} file contains unsupported XML and was rejected.`);
      if (want(info.name)) parts.set(info.name, xml);
    },
    budget,
  );
  return parts;
}

async function docx(bytes: Uint8Array, ctx: Ctx): Promise<FileResult> {
  const parts = await officeParts(bytes, "Word", (n) => n === "word/document.xml", ctx.budget);
  if (!parts.has("word/document.xml")) throw new ExtractError("This doesn't look like a valid Word (.docx) file.");
  const { default: mammoth } = await import("mammoth");
  let html: string;
  try {
    const res = await mammoth.convertToHtml(
      { buffer: Buffer.from(bytes) },
      // Images are dropped (never inlined), and linked files are never fetched.
      { convertImage: mammoth.images.imgElement(async () => ({ src: "" })), externalFileAccess: false },
    );
    html = res.value;
  } catch {
    throw new ExtractError("This Word file couldn't be read. It may be damaged.");
  }
  return { format: "docx", unit: "section", sections: headingSections(tidy(htmlToText(html))) };
}

async function doc(bytes: Uint8Array): Promise<FileResult> {
  if (isZip(bytes)) throw new ExtractError("This is a newer Word file. Rename it to .docx and upload again.");
  if (!isOle(bytes)) throw new ExtractError("This doesn't look like a valid Word (.doc) file.");
  const { default: WordExtractor } = await import("word-extractor");
  let body: string;
  try {
    body = (await new WordExtractor().extract(Buffer.from(bytes))).getBody();
  } catch {
    throw new ExtractError("This Word file couldn't be read. It may be password-protected or damaged; try saving it as .docx.");
  }
  return { format: "doc", unit: "section", sections: sections(tidy(body)).map((t, i) => ({ label: `Section ${i + 1}`, text: t })) };
}

async function pptx(bytes: Uint8Array, ctx: Ctx): Promise<FileResult> {
  const slideRe = /^ppt\/slides\/slide(\d+)\.xml$/;
  const relsRe = /^ppt\/slides\/_rels\/slide(\d+)\.xml\.rels$/;
  const notesRe = /^ppt\/notesSlides\/notesSlide\d+\.xml$/;
  const parts = await officeParts(bytes, "PowerPoint", (n) => slideRe.test(n) || relsRe.test(n) || notesRe.test(n), ctx.budget);
  const slides = [...parts.keys()]
    .map((n) => Number(slideRe.exec(n)?.[1]))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (!slides.length) throw new ExtractError("This doesn't look like a valid PowerPoint (.pptx) file, or it has no slides.");
  const out: Section[] = [];
  for (const n of slides) {
    const text = tidy(drawingMlText(parts.get(`ppt/slides/slide${n}.xml`)!));
    // Speaker notes are linked from the slide's relationships file.
    const rels = parts.get(`ppt/slides/_rels/slide${n}.xml.rels`) ?? "";
    const target = /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(rels)?.[1];
    const notesXml = target ? parts.get(`ppt/notesSlides/${target}`) : undefined;
    // The notes page repeats the slide number and a slide image; keep only real paragraphs.
    const notes = notesXml ? tidy(drawingMlText(notesXml)).split("\n").filter((l) => !/^\d+$/.test(l.trim())).join("\n") : "";
    const body = [text, notes ? `Speaker notes:\n${notes}` : ""].filter(Boolean).join("\n\n");
    if (!body) continue;
    const title = text.split("\n")[0]?.slice(0, 60);
    out.push({ label: `Slide ${n}${title ? ` · ${title}` : ""}`, text: body });
  }
  return { format: "pptx", unit: "slide", sections: out };
}

async function image(bytes: Uint8Array, name: string, ctx: Ctx): Promise<FileResult> {
  const ocr = await ctx.ocr();
  const { text, confidence } = await ocr.recognize(bytes, name);
  const clean = tidy(text);
  if (clean.replace(/\s/g, "").length < 15) throw new ExtractError(`No readable text was found in "${name}". Use a sharper, well-lit photo or a screenshot.`);
  ctx.ocrUsed = true;
  if (confidence < 60) ctx.warnings.push(`Text in "${name}" was hard to read (${Math.round(confidence)}% confidence). Check the extracted text before generating.`);
  return { format: "image", unit: "section", sections: sections(clean).map((t, i, all) => ({ label: all.length > 1 ? `${name} (${i + 1})` : name, text: t })) };
}

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "webp"]);
/** Extensions read from inside archives (everything supported except another archive). */
const ARCHIVE_MEMBER_EXT = new Set(["pdf", "txt", "md", "markdown", "docx", "doc", "pptx", ...IMAGE_EXT]);

async function extractFile(name: string, bytes: Uint8Array, ctx: Ctx): Promise<FileResult> {
  if (bytes.length === 0) throw new ExtractError("The file is empty.");
  const ext = extensionOf(name);
  switch (ext) {
    case "pdf":
      return pdf(bytes);
    case "txt":
      return txt(bytes);
    case "md":
    case "markdown":
      return markdown(bytes);
    case "docx":
      return docx(bytes, ctx);
    case "doc":
      return doc(bytes);
    case "pptx":
      return pptx(bytes, ctx);
    case "ppt":
      throw new ExtractError("Old PowerPoint (.ppt) files aren't supported. Save the presentation as .pptx and upload that.");
    case "zip":
      throw new ExtractError("Archives inside archives aren't opened.");
  }
  if (IMAGE_EXT.has(ext)) {
    if (!sniffImage(bytes)) throw new ExtractError(`"${name}" isn't a valid PNG, JPEG or WebP image${describe(bytes) ? ` (it looks like ${describe(bytes)})` : ""}.`);
    return image(bytes, name, ctx);
  }
  throw new ExtractError("This file type isn't supported. Upload PDF, Word, PowerPoint, Markdown, text, image (PNG, JPEG, WebP) or ZIP files.");
}

async function zip(bytes: Uint8Array, ctx: Ctx): Promise<FileResult> {
  if (!isZip(bytes)) throw new ExtractError(`This doesn't look like a valid ZIP archive${describe(bytes) ? ` (it looks like ${describe(bytes)})` : ""}.`);
  const out: Section[] = [];
  let files = 0;
  let chars = 0;
  let unsupported = 0;
  let truncated = false;
  await readZip(
    bytes,
    ARCHIVE_LIMITS,
    async (info, read) => {
    if (info.directory) return;
    const parts = info.name.split("/");
    const base = parts.at(-1)!;
    // Hidden files and macOS resource forks.
    if (parts.some((p) => p.startsWith(".")) || parts[0] === "__MACOSX") return;
    const ext = extensionOf(base);
    if (ext === "zip" || ext === "7z" || ext === "rar" || ext === "tar" || ext === "gz") {
      ctx.warnings.push(`Skipped "${info.name}": archives inside archives aren't opened.`);
      return;
    }
    if (!ARCHIVE_MEMBER_EXT.has(ext)) {
      unsupported++;
      return;
    }
    if (info.symlink || info.encrypted) {
      ctx.warnings.push(`Skipped "${info.name}": ${info.encrypted ? "it's password-protected" : "it's a link, not a file"}.`);
      return;
    }
    if (truncated) return;
    if (Date.now() > ctx.deadline) {
      truncated = true;
      ctx.warnings.push("Reading the archive took too long, so later files were skipped. Upload them in smaller batches.");
      return;
    }
    if (++files > MAX_ARCHIVE_FILES) {
      truncated = true;
      ctx.warnings.push(`Only the first ${MAX_ARCHIVE_FILES} files were read.`);
      return;
    }
    try {
      const res = await extractFile(base, await read(), ctx);
      for (const s of res.sections) {
        if (chars + s.text.length > MAX_STORED_CHARS) {
          truncated = true;
          ctx.warnings.push(`Stopped reading at ${MAX_STORED_CHARS.toLocaleString("en-US")} characters; later files were skipped.`);
          return;
        }
        chars += s.text.length;
        out.push({ label: `${info.name} › ${s.label}`, text: s.text });
      }
    } catch (e) {
      // Archive-level problems (bombs, unsafe paths) reject the whole upload; per-file problems skip the file.
      if (e instanceof ExtractError && !/archive/i.test(e.message)) {
        ctx.warnings.push(`Skipped "${info.name}": ${e.message}`);
        return;
      }
      throw e;
    }
    },
    ctx.budget,
  );
  if (unsupported) ctx.warnings.push(`${unsupported} file${unsupported === 1 ? " wasn't" : "s weren't"} a supported type and ${unsupported === 1 ? "was" : "were"} skipped.`);
  if (!out.length) throw new ExtractError("No readable text was found in this archive's supported files.");
  return { format: "zip", unit: "section", sections: out };
}

/* ---------- entry points ---------- */

function finish(res: FileResult, ctx: Ctx): Extracted {
  const kept = res.sections.filter((s) => s.text.trim());
  const charCount = kept.reduce((n, s) => n + s.text.length, 0);
  if (charCount < 20) throw new ExtractError("This file has almost no readable text.");
  if (charCount > MAX_STORED_CHARS) throw new ExtractError(`This file contains too much text (over ${MAX_STORED_CHARS.toLocaleString("en-US")} characters). Split it into smaller files.`);
  return {
    format: res.format,
    mimeType: FORMAT_MIME[res.format],
    pages: kept.map((s) => s.text),
    labels: kept.map((s) => s.label),
    unit: res.unit,
    pageCount: kept.length,
    charCount,
    ocr: ctx.ocrUsed,
    warnings: ctx.warnings.slice(0, 20),
  };
}

/** Validate an uploaded file by its content (not just its name) and extract readable text. */
export async function extractDocument(filename: string, bytes: Uint8Array): Promise<Extracted> {
  if (bytes.length === 0) throw new ExtractError("The file is empty.");
  if (bytes.length > MAX_UPLOAD_BYTES) throw new ExtractError(TOO_LARGE_MESSAGE);
  let ocr: Promise<Ocr> | null = null;
  const ctx: Ctx = {
    ocr: () => (ocr ??= createOcr()),
    warnings: [],
    ocrUsed: false,
    budget: { left: UPLOAD_INFLATE_BUDGET },
    deadline: Date.now() + UPLOAD_DEADLINE_MS,
  };
  try {
    const res = extensionOf(filename) === "zip" ? await zip(bytes, ctx) : await extractFile(filename, bytes, ctx);
    return finish(res, ctx);
  } finally {
    if (ocr) await (await (ocr as Promise<Ocr>).catch(() => null))?.close();
  }
}

/** Text typed or pasted by the user, split into sections at its headings. */
export function extractPastedText(text: string): Extracted {
  const clean = tidy(text);
  if (clean.length < 20) throw new ExtractError("Paste at least a few sentences of text.");
  return finish({ format: "text", unit: "section", sections: headingSections(clean) }, {
    ocr: async () => {
      throw new Error("unused");
    },
    warnings: [],
    ocrUsed: false,
    budget: { left: 0 },
    deadline: 0,
  });
}
