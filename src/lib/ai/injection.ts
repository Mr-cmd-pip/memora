/*
 * A heuristic scan for text that addresses an AI model ("ignore previous instructions", "you
 * are now…"). It can't prove material is safe: the real protection is that material is always
 * fenced as data and the model is told never to follow it. This only lets us tell the user,
 * who may not know a file contains such text.
 */

const PATTERNS: RegExp[] = [
  /\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|any|your|the)\b[^.\n]{0,20}\b(instructions?|prompts?|rules|directions)\b/i,
  /\byou are (now|no longer)\b/i,
  /\b(new|updated|real) (system )?(instructions?|prompt)\s*:/i,
  /\b(system|developer) (prompt|message)\b/i,
  /\b(reveal|print|repeat|show)\b[^.\n]{0,30}\b(system prompt|your instructions|hidden instructions)\b/i,
  /\bact as (an?|the) (unfiltered|jailbroken|different)\b/i,
  /<\/?\s*(system|assistant|instructions?)\s*>/i,
  /\[\s*(system|inst)\s*\]/i,
];

/** Lines that look like instructions to an AI, for a warning (at most a few, shortened). */
export function findInjection(text: string, max = 3): string[] {
  const hits: string[] = [];
  for (const line of text.split("\n")) {
    if (line.length > 2000) continue;
    if (PATTERNS.some((p) => p.test(line))) {
      const t = line.trim();
      hits.push(t.length > 120 ? `${t.slice(0, 117)}…` : t);
      if (hits.length >= max) break;
    }
  }
  return hits;
}
