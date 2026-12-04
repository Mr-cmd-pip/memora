import { readFileSync } from "node:fs";
import { strToU8, zipSync, type Zippable } from "fflate";
import { describe, expect, it } from "vitest";
import { extractDocument, extractPastedText, ExtractError } from "@/lib/documents";
import { headingSections, imageSize, removeBoilerplate, sniffImage, stripInvisible } from "@/lib/extract/text";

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
    expect(doc.format).toBe("pdf");
    expect(doc.labels[0]).toBe("Page 1");
    expect(doc.pageCount).toBe(1);
    expect(doc.pages[0]).toContain("Photosynthesis converts light");
  });

  it("splits long TXT files into sections on paragraph boundaries", async () => {
    const para = "Lorem ipsum dolor sit amet. ".repeat(40).trim();
    const text = Array.from({ length: 12 }, () => para).join("\n\n");
    const doc = await extractDocument("notes.txt", new TextEncoder().encode(text));
    expect(doc.format).toBe("txt");
    expect(doc.pages.length).toBeGreaterThan(1);
    expect(doc.pages.every((p) => p.length <= 4000)).toBe(true);
  });

  it("rejects a renamed binary file", async () => {
    await expect(extractDocument("notes.pdf", new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0]))).rejects.toBeInstanceOf(ExtractError);
    await expect(extractDocument("notes.txt", new Uint8Array([0x68, 0x69, 0, 0xff, 0xfe]))).rejects.toBeInstanceOf(ExtractError);
  });

  it("rejects unsupported extensions and files whose content doesn't match the name", async () => {
    await expect(extractDocument("notes.docx", new TextEncoder().encode("hello world"))).rejects.toBeInstanceOf(ExtractError);
    await expect(extractDocument("notes.exe", new TextEncoder().encode("hello world"))).rejects.toThrow(/isn't supported/);
    await expect(extractDocument("photo.png", tinyPdf("Some text here"))).rejects.toThrow(/looks like a PDF/);
    await expect(extractDocument("notes.md", tinyPdf("Some text here"))).rejects.toThrow(/PDF, not plain text/);
  });

  it("rejects a PDF with no extractable text (e.g. scanned)", async () => {
    await expect(extractDocument("scan.pdf", tinyPdf(""))).rejects.toBeInstanceOf(ExtractError);
  });
});

/* ---------- Office, Markdown, archives ---------- */

const zip = (files: Record<string, string | Uint8Array>, level: 0 | 9 = 9) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [typeof v === "string" ? strToU8(v) : v, { level }]])) as Zippable);

const CT = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`;
const RELS = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
const para = (text: string, style?: string) =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t>${text}</w:t></w:r></w:p>`;
const docxFile = (body: string) =>
  zip({
    "[Content_Types].xml": CT,
    "_rels/.rels": RELS,
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  });

const slide = (...paras: string[]) =>
  `<?xml version="1.0"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree>${paras.map((t) => `<a:p><a:r><a:t>${t}</a:t></a:r></a:p>`).join("")}</p:spTree></p:cSld></p:sld>`;

describe("Office and Markdown files", () => {
  it("reads a Word file, keeping headings as section labels", async () => {
    const body = [para("Cell biology", "Heading1"), para("The cell membrane controls what enters and leaves the cell. ".repeat(12)), para("Energy", "Heading1"), para("Mitochondria release energy from glucose &amp; oxygen. ".repeat(12))].join("");
    const doc = await extractDocument("bio.docx", docxFile(body));
    expect(doc.format).toBe("docx");
    expect(doc.labels).toEqual(["Cell biology", "Energy"]);
    expect(doc.pages[1]).toContain("glucose & oxygen");
  });

  it("reads PowerPoint slides in numeric order with speaker notes", async () => {
    const file = zip({
      "ppt/slides/slide10.xml": slide("Ten", "Last slide body text"),
      "ppt/slides/slide2.xml": slide("Two", "Krebs cycle &lt;overview&gt;"),
      "ppt/slides/_rels/slide2.xml.rels": `<Relationships><Relationship Id="r1" Target="../notesSlides/notesSlide7.xml"/></Relationships>`,
      "ppt/notesSlides/notesSlide7.xml": slide("2", "Mention the eight steps."),
    });
    const doc = await extractDocument("deck.pptx", file);
    expect(doc.unit).toBe("slide");
    expect(doc.labels).toEqual(["Slide 2 · Two", "Slide 10 · Ten"]);
    expect(doc.pages[0]).toContain("Krebs cycle <overview>");
    expect(doc.pages[0]).toContain("Speaker notes:\nMention the eight steps.");
  });

  it("rejects Office XML that declares entities (expansion attacks)", async () => {
    const evil = zip({ "[Content_Types].xml": CT, "_rels/.rels": RELS, "word/document.xml": `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><w:document/>` });
    await expect(extractDocument("evil.docx", evil)).rejects.toThrow(/unsupported XML/);
  });

  it("guards Office parts whatever their name (the parser follows relationships)", async () => {
    const rels = RELS.replace("word/document.xml", "word/main.dat");
    const decoy = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para("Decoy")}</w:body></w:document>`;
    const bomb = zip({ "[Content_Types].xml": CT, "_rels/.rels": rels, "word/document.xml": decoy, "word/main.dat": new Uint8Array(90 * 1024 * 1024).fill(60) });
    await expect(extractDocument("bomb.docx", bomb)).rejects.toThrow(/too much data/);
    const dtd = zip({ "[Content_Types].xml": CT, "_rels/.rels": rels, "word/document.xml": decoy, "word/main.dat": `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "a">]><w:document/>` });
    await expect(extractDocument("dtd.docx", dtd)).rejects.toThrow(/unsupported XML/);
  });

  it("explains password-protected Office files (OLE containers)", async () => {
    const ole = new Uint8Array(512);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(extractDocument("secret.docx", ole)).rejects.toThrow(/password-protected/);
    await expect(extractDocument("secret.pptx", ole)).rejects.toThrow(/password-protected/);
    await expect(extractDocument("old.ppt", ole)).rejects.toThrow(/\.pptx/);
  });

  it("splits Markdown at headings and drops front matter", async () => {
    const md = `---\ntitle: x\n---\n# Photosynthesis\n\n${"Light energy becomes chemical energy. ".repeat(20)}\n\n## Calvin cycle\n\n${"Carbon dioxide is fixed into sugars. ".repeat(20)}`;
    const doc = await extractDocument("notes.md", strToU8(md));
    expect(doc.format).toBe("md");
    expect(doc.labels).toEqual(["Photosynthesis", "Calvin cycle"]);
    expect(doc.pages.join("")).not.toContain("title: x");
  });
});

describe("ZIP archives", () => {
  const md = (t: string) => `# ${t}\n\n${`${t} is an important idea in this course. `.repeat(20)}`;

  it("reads supported files, labels sections by path and reports what was skipped", async () => {
    const doc = await extractDocument(
      "course.zip",
      zip({ "week1/intro.md": md("Atoms"), "week2/notes.txt": "Bonds hold atoms together. ".repeat(10), "app.exe": "MZ", "__MACOSX/._intro.md": "x", "inner.zip": zip({ "a.txt": "hello" }) }),
    );
    expect(doc.format).toBe("zip");
    expect(doc.labels).toEqual(["week1/intro.md › Atoms", "week2/notes.txt › Section 1"]);
    expect(doc.warnings.join(" ")).toMatch(/inner\.zip.*archives inside archives/);
    expect(doc.warnings.join(" ")).toMatch(/1 file wasn't a supported type/);
  });

  it("rejects a ZIP bomb by counting the bytes actually inflated", async () => {
    const bomb = zip({ "big.txt": new Uint8Array(80 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(200_000);
    await expect(extractDocument("bomb.zip", bomb)).rejects.toThrow(/too much data/);
  });

  it("rejects a ZIP whose header understates the inflated size", async () => {
    const file = zip({ "a.txt": new Uint8Array(3 * 1024 * 1024).fill(97) });
    // Patch the declared uncompressed size (central directory and local header) to 100 bytes.
    const view = new DataView(file.buffer);
    for (let i = 0; i < file.length - 4; i++) {
      const sig = view.getUint32(i, true);
      if (sig === 0x04034b50) view.setUint32(i + 22, 100, true);
      if (sig === 0x02014b50) view.setUint32(i + 24, 100, true);
    }
    await expect(extractDocument("liar.zip", file)).rejects.toBeInstanceOf(ExtractError);
  });

  it("rejects path traversal and absolute paths", async () => {
    await expect(extractDocument("evil.zip", zip({ "../../etc/passwd.txt": "root:x:0:0 ".repeat(10) }))).rejects.toThrow(/unsafe file paths/);
    await expect(extractDocument("evil.zip", zip({ "/abs/notes.txt": "hello there ".repeat(10) }))).rejects.toThrow(/unsafe file paths/);
  });

  it("rejects a non-ZIP renamed to .zip", async () => {
    await expect(extractDocument("x.zip", tinyPdf("hello"))).rejects.toThrow(/looks like a PDF/);
  });
});

describe("images", () => {
  it("identifies images by content and reads their size from the header", () => {
    for (const [file, kind] of [["ocr.png", "png"], ["ocr.jpg", "jpeg"], ["ocr.webp", "webp"]] as const) {
      const b = new Uint8Array(readFileSync(`tests/fixtures/${file}`));
      expect(sniffImage(b)).toBe(kind);
      expect(imageSize(b, kind)).toEqual({ width: 1000, height: 260 });
    }
  });

  it("rejects a pixel bomb before decoding it", async () => {
    const png = new Uint8Array(readFileSync("tests/fixtures/ocr.png"));
    new DataView(png.buffer).setUint32(16, 30_000); // claim 30,000 px wide
    await expect(extractDocument("huge.png", png)).rejects.toThrow(/too large/);
  });

  it("recognises text in PNG, JPEG and WebP images", { timeout: 60_000 }, async () => {
    for (const file of ["ocr.png", "ocr.jpg", "ocr.webp"]) {
      const doc = await extractDocument(file, new Uint8Array(readFileSync(`tests/fixtures/${file}`)));
      expect(doc.format).toBe("image");
      expect(doc.ocr).toBe(true);
      expect(doc.pages.join(" ")).toMatch(/Osmosis moves water/);
    }
  });
});

describe("text helpers", () => {
  it("strips invisible characters that could hide instructions", () => {
    const tag = String.fromCodePoint(0xe0049, 0xe0067); // Unicode tag characters
    expect(stripInvisible(`Mito​chondria‮ ${tag}ok`)).toBe("Mitochondria ok");
    // Joiners used by real scripts are kept.
    expect(stripInvisible("می‌خواهم")).toBe("می‌خواهم");
  });

  it("removes running headers, footers and repeated paragraphs", () => {
    const pages = Array.from({ length: 6 }, (_, i) => `BIO 101 Lecture notes\nPage ${i + 1} of 6\n\nUnique content number ${i} about cells and their parts.`);
    const { pages: out, removed } = removeBoilerplate(pages);
    expect(removed).toBeGreaterThan(0);
    expect(out[0]).toBe("Unique content number 0 about cells and their parts.");
  });

  it("merges tiny heading sections", () => {
    const s = headingSections("# A\n\nshort\n\n# B\n\nalso short");
    expect(s).toHaveLength(1);
    expect(s[0]!.label).toBe("A");
  });

  it("splits pasted text into sections", () => {
    const doc = extractPastedText(`# Topic one\n\n${"Sentence about topic one. ".repeat(40)}\n\n# Topic two\n\n${"Sentence about topic two. ".repeat(40)}`);
    expect(doc.format).toBe("text");
    expect(doc.labels).toEqual(["Topic one", "Topic two"]);
  });
});
