// Minimal type declarations for untyped document-processing packages.
declare module "word-extractor" {
  type Document = { getBody(): string; getFootnotes(): string; getHeaders(opts?: { includeFooters?: boolean }): string };
  export default class WordExtractor {
    extract(source: string | Buffer): Promise<Document>;
  }
}
declare module "@tesseract.js-data/eng" {
  const data: { code: string; gzip: boolean; langPath: string };
  export default data;
}
