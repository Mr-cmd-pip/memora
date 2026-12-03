import { describe, expect, it } from "vitest";
import { extractDocument, ExtractError } from "@/lib/documents";

/** A minimal one-page PDF with the given text (Helvetica). */
function tinyPdf(text: string) {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

describe("extractDocument", () => {
  it("extracts text from a PDF", async () => {
    const doc = await extractDocument("notes.pdf", tinyPdf("Photosynthesis converts light into chemical energy."));
    expect(doc.kind).toBe("pdf");
    expect(doc.pageCount).toBe(1);
    expect(doc.pages[0]).toContain("Photosynthesis converts light");
  });

  it("splits long TXT files into sections on paragraph boundaries", async () => {
    const para = "Lorem ipsum dolor sit amet. ".repeat(40).trim();
    const text = Array.from({ length: 12 }, () => para).join("\n\n");
    const doc = await extractDocument("notes.txt", new TextEncoder().encode(text));
    expect(doc.kind).toBe("txt");
    expect(doc.pages.length).toBeGreaterThan(1);
    expect(doc.pages.every((p) => p.length <= 4000)).toBe(true);
  });

  it("rejects a renamed binary file", async () => {
    await expect(extractDocument("notes.pdf", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0]))).rejects.toBeInstanceOf(ExtractError);
    await expect(extractDocument("notes.txt", new Uint8Array([0x68, 0x69, 0, 0xff, 0xfe]))).rejects.toBeInstanceOf(ExtractError);
  });

  it("rejects unsupported extensions", async () => {
    await expect(extractDocument("notes.docx", new TextEncoder().encode("hello world"))).rejects.toBeInstanceOf(ExtractError);
  });

  it("rejects a PDF with no extractable text (e.g. scanned)", async () => {
    await expect(extractDocument("scan.pdf", tinyPdf(""))).rejects.toBeInstanceOf(ExtractError);
  });
});
