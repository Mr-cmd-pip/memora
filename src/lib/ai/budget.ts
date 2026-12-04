/*
 * Size and token budgets for AI requests, shared by the browser (live estimates) and the server
 * (the real checks). Pure constants and arithmetic only.
 */

/** Material up to this size is sent in a single request. */
export const SINGLE_REQUEST_CHARS = 60_000;
/** Longer material is split into parts of about this size, each sent in its own request. */
export const PART_CHARS = 40_000;
/** Most parts in one generation run; longer material must be narrowed first. */
export const MAX_PARTS = 8;
/** Most material (characters) one generation run can cover. */
export const MAX_RUN_CHARS = PART_CHARS * MAX_PARTS;
/** Most cards requested from one part, and in one run. */
export const MAX_CARDS_PER_REQUEST = 30;
export const MAX_CARDS_PER_RUN = 60;

/** Rough token estimate (about 3.6 characters per token for English prose). */
export const estimateTokens = (chars: number) => Math.ceil(chars / 3.6);

/** Fixed prompt overhead per request (system prompt and instructions), in tokens. */
export const PROMPT_OVERHEAD_TOKENS = 700;

/** Expected number of requests for this much material (the server's split may differ slightly). */
export const estimateParts = (chars: number) => (chars <= SINGLE_REQUEST_CHARS ? 1 : Math.ceil(chars / PART_CHARS));

/** Approximate output tokens for a number of cards, by answer length. */
export function estimateOutputTokens(cards: number, answerLength: "brief" | "short" | "detailed" = "short") {
  return cards * { brief: 70, short: 110, detailed: 220 }[answerLength] + 100;
}
