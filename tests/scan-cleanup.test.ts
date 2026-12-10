import { describe, expect, it } from "vitest";
import words from "@/lib/scan/words-en.json";
import { cleanLines, closest, distance, format, makeDictionary, type OcrLine } from "@/lib/scan/cleanup";

const dict = makeDictionary(words as string[], ["behaviour", "environmental", "livelihood"]);
const line = (...ws: [string, number][]): OcrLine => ws.map(([text, conf]) => ({ text, conf }));

describe("distance", () => {
  it("charges look-alike swaps less than other edits", () => {
    expect(distance("pollution", "po11ution", 3)).toBe(1);
    expect(distance("pollution", "pozzution", 3)).toBe(2);
  });
  it("gives up past the limit", () => expect(distance("abcdef", "uvwxyz", 1)).toBeGreaterThan(1));
});

describe("closest", () => {
  it("fixes a misread word to the one clear match", () => expect(closest("environrnental", dict)).toBe("environmental"));
  it("keeps endings on inflected words", () => expect(closest("dlseases", dict)).toBe("diseases"));
  it("never auto-corrects short words", () => expect(closest("cax", dict)).toBeNull());
  it("refuses words that are too far from anything", () => expect(closest("xqzvkw", dict)).toBeNull());
});

describe("cleanLines", () => {
  it("leaves confident words alone, even unknown ones", () => {
    const r = cleanLines([line(["Zorblax", 95], ["floods", 90])], { dict });
    expect(r.text).toBe("Zorblax floods");
    expect(r.fixes).toEqual([]);
  });
  it("corrects medium-confidence misreads and keeps the raw text", () => {
    const r = cleanLines([line(["Flooding", 90], ["affects", 88], ["transportaton", 60], ["and", 90], ["classes", 88]), line(["liveIihood", 55])], { dict });
    expect(r.text).toContain("transportation");
    expect(r.text).toContain("livelihood");
    expect(r.raw).toContain("transportaton");
  });
  it("does not replace a low-confidence word with a dictionary word", () => {
    const r = cleanLines([line(["the", 90], ["qzxvbn", 20], ["water", 90])], { dict });
    expect(r.text).toContain("qzxvbn");
    expect(r.uncertain).toContain("qzxvbn");
  });
  it("accepts regular plurals and endings without correcting them", () => {
    const r = cleanLines([line(["Dirty", 70], ["diseases", 60], ["communities", 60], ["policies", 60])], { dict });
    expect(r.fixes).toEqual([]);
  });
  it("drops stray symbols and marks scribbled lines unclear instead of inventing text", () => {
    const r = cleanLines([line(["—", 30], ["Ee", 20], ["BE", 25], ["zxq", 15])], { dict });
    expect(r.text).toBe("[unclear]");
    expect(r.unclear).toBe(1);
  });
});

describe("format", () => {
  it("makes bullets, numbered items and headings", () => {
    expect(format(["• Air pollution", "1) Everyday lives", "ENVIRONMENTAL SOCIOLOGY", "text"])).toBe("- Air pollution\n1. Everyday lives\n\n### Environmental Sociology\n\ntext");
  });
  it("makes plain lines separate paragraphs, joins hyphenated breaks and drops repeats", () => { expect(format(["environ-", "mental"])).toBe("environmental"); expect(format(["same", "same"])).toBe("same"); expect(format(["one", "two"])).toBe("one\n\ntwo"); });
});
