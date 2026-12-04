import "server-only";
import { MAX_PDF_PAGES, MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE } from "./upload-limits";

export { MAX_PDF_PAGES, MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE };
export const MAX_STORED_CHARS = 1_000_000;
export const MAX_DOCUMENTS = 50;
export const UPLOADS_PER_HOUR = 20;
const TXT_SECTION_CHARS = 4000;

export class ExtractError extends Error {}

export type Extracted = { kind: "pdf" | "txt"; mimeType: string; pages: string[]; pageCount: number; charCount: number };

const isPdf = (b: Uint8Array) => b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d; // %PDF-

/** Tidy extracted text: normalise line endings and whitespace, keep paragraphs. */
function tidy(s: string) {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Split plain text into ~4,000-character sections on paragraph boundaries, so long files can be processed in parts. */
function sections(text: string) {
  const out: string[] = [];
  let cur = "";
  for (const para of text.split(/\n{2,}/)) {
    if (cur && cur.length + para.length + 2 > TXT_SECTION_CHARS) {
      out.push(cur);
      cur = "";
    }
    if (para.length > TXT_SECTION_CHARS) {
      for (let i = 0; i < para.length; i += TXT_SECTION_CHARS) out.push(para.slice(i, i + TXT_SECTION_CHARS));
      continue;
    }
    cur = cur ? `${cur}\n\n${para}` : para;
  }
  if (cur) out.push(cur);
  return out;
}

/** Validate a file by its content (not just its name) and extract readable text. */
export async function extractDocument(filename: string, bytes: Uint8Array): Promise<Extracted> {
  if (bytes.length === 0) throw new ExtractError("The file is empty.");
  if (bytes.length > MAX_UPLOAD_BYTES) throw new ExtractError(TOO_LARGE_MESSAGE);
  const ext = filename.toLowerCase().split(".").pop();

  if (ext === "pdf") {
    if (!isPdf(bytes)) throw new ExtractError("This doesn't look like a valid PDF file.");
    const { getDocumentProxy, extractText } = await import("unpdf");
    let pdf;
    try {
      pdf = await getDocumentProxy(bytes.slice()); // pdf.js takes ownership of (detaches) the buffer it is given
    } catch (e) {
      const name = (e as { name?: string })?.name;
      if (name === "PasswordException") throw new ExtractError("This PDF is password-protected. Remove the password and try again.");
      throw new ExtractError("This PDF couldn't be read. It may be damaged.");
    }
    try {
      if (pdf.numPages > MAX_PDF_PAGES) {
        throw new ExtractError(`PDFs can have up to ${MAX_PDF_PAGES} pages (this one has ${pdf.numPages}).`);
      }
      const { text } = await extractText(pdf, { mergePages: false });
      const pages = text.map(tidy);
      const charCount = pages.reduce((n, p) => n + p.length, 0);
      if (charCount < 20) {
        throw new ExtractError(
          "No readable text was found. This PDF may be scanned images; text recognition (OCR) isn't supported.",
        );
      }
      if (charCount > MAX_STORED_CHARS) throw new ExtractError("This PDF contains too much text (over 1,000,000 characters).");
      return { kind: "pdf", mimeType: "application/pdf", pages, pageCount: pages.length, charCount };
    } finally {
      await pdf.loadingTask.destroy().catch(() => {});
    }
  }

  if (ext === "txt") {
    if (isPdf(bytes)) throw new ExtractError("This file is a PDF. Rename it to .pdf and upload again.");
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new ExtractError("This text file isn't valid UTF-8 text.");
    }
    if (text.includes("\u0000")) throw new ExtractError("This file contains binary data, not plain text.");
    text = tidy(text.replace(/^﻿/, ""));
    if (text.length < 20) throw new ExtractError("This text file has almost no content.");
    if (text.length > MAX_STORED_CHARS) throw new ExtractError("This text file is too long (over 1,000,000 characters).");
    const pages = sections(text);
    return { kind: "txt", mimeType: "text/plain", pages, pageCount: pages.length, charCount: text.length };
  }

  throw new ExtractError("Only PDF and TXT files are supported.");
}
