/**
 * Fixed lists the pages and forms share. They live apart from validation.ts, which pulls in Zod
 * (about 31 kB compressed): a client component importing a list from there would ship Zod to the browser.
 */

export const VISIBILITIES = ["PRIVATE", "UNLISTED", "PUBLIC"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** Fixed categories, separate from free-form subjects, so Explore can filter consistently. */
export const CATEGORIES = [
  "Science",
  "Mathematics",
  "Languages",
  "History",
  "Technology",
  "Arts",
  "Business",
  "Health",
  "Exam prep",
  "Other",
] as const;

export const REPORT_REASONS = {
  spam: "Spam or advertising",
  inappropriate: "Inappropriate or offensive",
  misleading: "Misleading or inaccurate",
  copyright: "Copyright infringement",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
