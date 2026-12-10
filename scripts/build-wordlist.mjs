// Regenerates src/lib/scan/words-en.json from a system word list (default: macOS /usr/share/dict/words).
// Lower-case plain words of 3–14 letters only: no proper nouns, abbreviations, hyphens or accents.
import { readFileSync, writeFileSync } from "node:fs";

const src = process.argv[2] ?? "/usr/share/dict/words";
const words = [...new Set(readFileSync(src, "utf8").split("\n").filter((w) => /^[a-z]{3,14}$/.test(w)))].sort();
writeFileSync(new URL("../src/lib/scan/words-en.json", import.meta.url), JSON.stringify(words));
console.log(words.length, "words");
