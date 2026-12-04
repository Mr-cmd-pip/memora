/*
 * Flashcard generation settings, shared by the browser (the form) and the server (validation
 * and prompts). Free-text settings are cleaned here and always treated as data in prompts.
 */

export const QUESTION_TYPES = ["mixed", "definition", "concept", "application", "cloze", "truefalse"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, { label: string; hint: string }> = {
  mixed: { label: "Mixed", hint: "A blend suited to the material" },
  definition: { label: "Definitions", hint: "Term → meaning" },
  concept: { label: "Concepts", hint: "How and why things work" },
  application: { label: "Application", hint: "Scenarios and problems" },
  cloze: { label: "Fill in the blank", hint: "Complete a key sentence" },
  truefalse: { label: "True or false", hint: "Judge a statement, then explain" },
};

export const ANSWER_LENGTHS = ["brief", "short", "detailed"] as const;
export type AnswerLength = (typeof ANSWER_LENGTHS)[number];

export const ANSWER_LENGTH_LABELS: Record<AnswerLength, string> = {
  brief: "Brief",
  short: "Short",
  detailed: "Detailed",
};

/** Output languages. "source" keeps the material's own language. */
export const LANGUAGES = [
  ["source", "Same as the material"],
  ["en", "English"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["de", "German"],
  ["it", "Italian"],
  ["pt", "Portuguese"],
  ["nl", "Dutch"],
  ["pl", "Polish"],
  ["tr", "Turkish"],
  ["ru", "Russian"],
  ["ar", "Arabic"],
  ["hi", "Hindi"],
  ["id", "Indonesian"],
  ["fil", "Filipino"],
  ["vi", "Vietnamese"],
  ["zh", "Chinese (Simplified)"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
] as const;
export type Language = (typeof LANGUAGES)[number][0];
export const LANGUAGE_CODES = LANGUAGES.map(([code]) => code) as unknown as readonly [Language, ...Language[]];
export const languageName = (code: Language) => LANGUAGES.find(([c]) => c === code)?.[1] ?? "English";

export const MAX_TOPICS = 8;
export const MAX_TOPIC_CHARS = 80;
export const MAX_OBJECTIVES_CHARS = 500;

export type GenerationOptions = {
  questionType: QuestionType;
  answerLength: AnswerLength;
  language: Language;
  topics: string[];
  objectives: string;
};

export const DEFAULT_OPTIONS: GenerationOptions = { questionType: "mixed", answerLength: "short", language: "source", topics: [], objectives: "" };

/** One line, no control or markup characters, length-limited. */
export function cleanSetting(s: string, max: number) {
  return s
    .replace(/[\u0000-\u001f\u007f<>`]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Normalise free-text settings (topics deduplicated, case-insensitively). */
export function cleanOptions(o: GenerationOptions): GenerationOptions {
  const seen = new Set<string>();
  const topics = o.topics
    .map((t) => cleanSetting(t, MAX_TOPIC_CHARS))
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, MAX_TOPICS);
  return { ...o, topics, objectives: cleanSetting(o.objectives, MAX_OBJECTIVES_CHARS) };
}
