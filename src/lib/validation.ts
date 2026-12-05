import { z } from "zod";
import { STUDY_MODES } from "./srs";
import { MAX_PASSWORD_BYTES, containsPersonalInfo, isCommonPassword, passwordBytes } from "./password-strength";

const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);
const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .refine((p) => passwordBytes(p) <= MAX_PASSWORD_BYTES, `Password is too long: use at most ${MAX_PASSWORD_BYTES} bytes (about ${MAX_PASSWORD_BYTES} characters)`)
  .refine((p) => !isCommonPassword(p), "That password is too common. Pick something harder to guess, like a few unrelated words");

export const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Username must be at least 3 characters")
  .max(20, "Username must be at most 20 characters")
  .regex(/^[a-z0-9_]+$/, "Use only letters, numbers and underscores");

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(80),
    username,
    email,
    password,
  })
  .refine((d) => !containsPersonalInfo(d.password, d), {
    message: "Don't build your password from your name, username or email",
    path: ["password"],
  });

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
const category = z
  .string()
  .refine((v) => v === "" || (CATEGORIES as readonly string[]).includes(v), "Choose a category from the list");

export const REPORT_REASONS = {
  spam: "Spam or advertising",
  inappropriate: "Inappropriate or offensive",
  misleading: "Misleading or inaccurate",
  copyright: "Copyright infringement",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export const reportSchema = z.object({
  kind: z.enum(["note", "deck"]),
  id: z.string().min(1).max(64),
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
  details: z.string().trim().max(1000),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required").max(128),
});

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  username,
  email,
  bio: z.string().trim().max(280, "Bio must be at most 280 characters"),
});

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required").max(128),
    newPassword: password,
    confirmPassword: z.string().max(128),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string().max(128) })
  .refine((d) => d.password === d.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });

export const forgotPasswordSchema = z.object({ email });

const tag = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(32)
  .regex(/^[\p{L}\p{N} _\-+#.]+$/u, "Tags may only use letters, numbers, spaces and - _ + # .");

const tags = z.array(tag).max(20, "At most 20 tags").transform((t) => [...new Set(t)]);

export const noteSchema = z.object({
  title: z.string().trim().max(200),
  description: z.string().trim().max(500),
  subject: z.string().trim().max(60),
  category,
  content: z.string().max(200_000, "Note is too long"),
  tags,
});
export type NoteInput = z.input<typeof noteSchema>;

export const cardSchema = z.object({
  id: z.string().max(64).optional(),
  question: z.string().trim().min(1, "Every card needs a question").max(2000),
  answer: z.string().trim().min(1, "Every card needs an answer").max(5000),
});

export const deckSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  description: z.string().trim().max(500),
  subject: z.string().trim().max(60),
  category,
  tags,
  cards: z.array(cardSchema).max(500, "A deck can have at most 500 cards"),
});
export type DeckInput = z.input<typeof deckSchema>;

export const studyResultSchema = z.object({
  /** null for a spaced-review session that spans several decks. */
  deckId: z.string().min(1).max(64).nullable(),
  mode: z.enum(STUDY_MODES).default("flashcard"),
  durationSec: z.number().int().min(0).max(60 * 60 * 24),
  results: z
    .array(z.object({ cardId: z.string().min(1).max(64), known: z.boolean() }))
    .min(1)
    .max(500),
});

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export function fieldErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
