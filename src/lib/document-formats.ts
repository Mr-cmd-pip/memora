/*
 * Supported upload formats, shared by the browser (accept list, prechecks, labels) and the server.
 */

export const DOC_FORMATS = ["pdf", "txt", "md", "docx", "doc", "pptx", "image", "zip", "text", "scan"] as const;
export type DocFormat = (typeof DOC_FORMATS)[number];
export type DocUnit = "page" | "slide" | "section";

/** File extensions accepted for upload. */
export const UPLOAD_EXTENSIONS = ["pdf", "docx", "doc", "pptx", "md", "markdown", "txt", "png", "jpg", "jpeg", "webp", "zip"] as const;

export const UPLOAD_ACCEPT = [
  ...UPLOAD_EXTENSIONS.map((e) => `.${e}`),
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/markdown",
  "text/plain",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/zip",
].join(",");

export const FORMAT_MIME: Record<DocFormat, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  image: "image/*",
  zip: "application/zip",
  text: "text/plain",
  scan: "image/jpeg",
};

export const FORMAT_LABELS: Record<DocFormat, string> = {
  pdf: "PDF",
  txt: "Text",
  md: "Markdown",
  docx: "Word",
  doc: "Word",
  pptx: "PowerPoint",
  image: "Image",
  zip: "ZIP",
  text: "Pasted text",
  scan: "Camera scan",
};

export const extensionOf = (name: string) => (/\.([a-z0-9]{1,10})$/i.exec(name)?.[1] ?? "").toLowerCase();

/** Format of a stored document. Documents uploaded before formats were recorded are PDF or TXT. */
export function formatOf(doc: { format: string; mimeType: string }): DocFormat {
  if ((DOC_FORMATS as readonly string[]).includes(doc.format)) return doc.format as DocFormat;
  return doc.mimeType === "application/pdf" ? "pdf" : "txt";
}

export function unitOf(format: DocFormat): DocUnit {
  return format === "pdf" || format === "scan" ? "page" : format === "pptx" ? "slide" : "section";
}

/** Strip the extension for titles ("lecture 3.pdf" → "lecture 3"). */
export const baseTitle = (name: string) => name.replace(/\.(pdf|docx?|pptx|md|markdown|txt|png|jpe?g|webp|zip)$/i, "");
