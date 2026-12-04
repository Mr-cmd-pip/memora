import { describe, expect, it } from "vitest";
import { countLabel, parseMarkdownFile, plainText, readingMinutes, safeFileName, toMarkdownFile, uniqueName, wordCount } from "@/lib/note-text";
import { buildTree, depthOf, flatten, isAncestor, subtreeHeight, subtreeIds } from "@/lib/folders";
import { highlight, scoreNote, searchTerms, snippet } from "@/lib/note-search";

describe("word count and reading time", () => {
  it("counts words, not Markdown syntax", () => {
    expect(wordCount("# Cell biology\n\n- **Mitochondria** make ATP\n- [ ] Read [chapter 3](https://x.test)")).toBe(8);
    expect(wordCount("")).toBe(0);
    expect(plainText("`code` and ~~gone~~")).toBe("code and gone");
  });
  it("counts CJK text by word, not as one blob", () => {
    expect(wordCount("我喜欢学习生物学")).toBeGreaterThan(1);
  });
  it("estimates reading time at 220 words per minute", () => {
    expect(readingMinutes(0)).toBe(0);
    expect(readingMinutes(10)).toBe(1);
    expect(readingMinutes(1100)).toBe(5);
    expect(countLabel(440)).toBe("440 words · 2 min read");
  });
});

describe("Markdown files", () => {
  const note = {
    title: 'Krebs: "cycle"',
    description: "Steps, in order",
    subject: "Biology",
    category: "Science",
    tags: ["metabolism", "exam, final"],
    folder: ["Term 1", "Bio"],
    content: "# Krebs\n\n---\n\nText with --- inside",
  };
  it("round-trips through export and import", () => {
    expect(parseMarkdownFile(toMarkdownFile(note), "x.md")).toEqual(note);
  });
  it("reads files without front matter", () => {
    const n = parseMarkdownFile("﻿# My heading\r\nBody", "fallback.md");
    expect(n.title).toBe("My heading");
    expect(n.content).toBe("# My heading\nBody");
    expect(parseMarkdownFile("just text", "dir/Lecture 4.txt").title).toBe("Lecture 4");
  });
  it("reads YAML block lists and unquoted values", () => {
    const n = parseMarkdownFile("---\ntitle: Plain title\ntags:\n  - one\n  - 'two'\n---\nBody", "a.md");
    expect(n.title).toBe("Plain title");
    expect(n.tags).toEqual(["one", "two"]);
    expect(parseMarkdownFile("---\ntags: ['it''s', \"a \\\"b\\\"\", c]\n---\n", "a.md").tags).toEqual(["it's", 'a "b"', "c"]);
  });
  it("makes safe, unique file names", () => {
    expect(safeFileName('a/b:c*?"<>|.')).toBe("a b c");
    expect(safeFileName("CON")).toBe("CON_");
    expect(safeFileName("   ")).toBe("Untitled");
    const taken = new Set<string>();
    expect(uniqueName("Notes", taken, ".md")).toBe("Notes.md");
    expect(uniqueName("notes", taken, ".md")).toBe("notes (2).md");
  });
});

describe("folders", () => {
  const f = [
    { id: "a", name: "Biology", parentId: null },
    { id: "b", name: "Cells", parentId: "a" },
    { id: "c", name: "Organelles", parentId: "b" },
    { id: "d", name: "Art", parentId: null },
  ];
  it("builds a sorted tree with paths", () => {
    const tree = buildTree(f);
    expect(tree.map((n) => n.name)).toEqual(["Art", "Biology"]);
    expect(flatten(tree).map((n) => n.path.join("/"))).toEqual(["Art", "Biology", "Biology/Cells", "Biology/Cells/Organelles"]);
  });
  it("detects cycles and measures depth", () => {
    expect(isAncestor(f, "a", "c")).toBe(true);
    expect(isAncestor(f, "c", "a")).toBe(false);
    expect(isAncestor(f, "b", "b")).toBe(true);
    expect(depthOf(f, "c")).toBe(3);
    expect(depthOf(f, null)).toBe(0);
    expect(subtreeHeight(f, "a")).toBe(3);
    expect(subtreeIds(f, "a").sort()).toEqual(["a", "b", "c"]);
  });
  it("survives a cycle already in the data", () => {
    const bad = [{ id: "x", name: "X", parentId: "y" }, { id: "y", name: "Y", parentId: "x" }];
    expect(flatten(buildTree(bad)).length).toBe(2);
    expect(depthOf(bad, "x")).toBe(2);
  });
});

describe("search", () => {
  const n = (over: Partial<Parameters<typeof scoreNote>[0]>) => ({ title: "", description: "", subject: "", tags: [], content: "", ...over });
  it("needs every term, and ranks title matches first", () => {
    const t = searchTerms('krebs "electron transport"');
    expect(t).toEqual(["krebs", "electron transport"]);
    expect(scoreNote(n({ content: "krebs only" }), t)).toBe(0);
    const inTitle = scoreNote(n({ title: "Krebs cycle", content: "electron transport chain" }), t);
    const inBody = scoreNote(n({ content: "krebs and the electron transport chain" }), t);
    expect(inTitle).toBeGreaterThan(inBody);
    expect(inBody).toBeGreaterThan(0);
  });
  it("matches tags and subject", () => {
    expect(scoreNote(n({ tags: ["exam"] }), ["exam"])).toBeGreaterThan(scoreNote(n({ content: "exam" }), ["exam"]));
  });
  it("builds a snippet around the first match", () => {
    const text = "word ".repeat(80) + "Glycolysis happens in the cytoplasm. " + "more ".repeat(80);
    const s = snippet(text, ["cytoplasm"]);
    expect(s[0]!.text).toBe("…");
    expect(s.some((p) => p.highlight && p.text === "cytoplasm")).toBe(true);
    expect(s.map((p) => p.text).join("").length).toBeLessThan(175);
  });
  it("highlights case-insensitively, preferring the longest overlap", () => {
    expect(highlight("ATP synthase", ["atp", "atp synthase"])).toEqual([{ text: "ATP synthase", highlight: true }]);
  });
});
