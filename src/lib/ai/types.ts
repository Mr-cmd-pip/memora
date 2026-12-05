import type { z } from "zod";

export const PROVIDER_IDS = ["gemini", "anthropic"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const MODES = ["economy", "balanced", "comprehensive"] as const;
export type Mode = (typeof MODES)[number];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  gemini: "Google Gemini",
  anthropic: "Anthropic Claude",
};

export const MODE_LABELS: Record<Mode, string> = {
  economy: "Economy",
  balanced: "Balanced",
  comprehensive: "Comprehensive",
};

/** A page photo sent for reading. Base64 JPEG, already resized and stripped of metadata by the browser. */
export type RequestImage = { mime: "image/jpeg" | "image/png" | "image/webp"; data: string };

/** One structured-output request, independent of provider. */
export type StructuredRequest<T extends z.ZodType = z.ZodType> = {
  system: string;
  prompt: string;
  /** Optional images shown to the model before the prompt (only for reading photographed pages). */
  images?: RequestImage[];
  schema: T;
  schemaName: string;
  maxOutputTokens: number;
  /** How hard the model should think; mapped to each provider's own setting. */
  effort: "low" | "medium" | "high";
  timeoutMs: number;
};

export type StructuredResult<T> = {
  data: T;
  inputTokens: number;
  outputTokens: number;
  model: string;
};

/**
 * Provider failures, classified once so the service can decide what to do.
 * fallback: another provider may succeed. retryable: the same provider may succeed shortly.
 */
export type ProviderErrorKind =
  | "not_configured" // no credential set
  | "auth" // credential invalid, expired or revoked
  | "quota" // billing quota / credits exhausted
  | "rate_limit" // too many requests right now
  | "unavailable" // outage, overload, 5xx, network
  | "timeout"
  | "model_unavailable" // configured model doesn't exist / not allowed for this key
  | "malformed" // response didn't match the schema
  | "too_long" // response hit the output limit / input too large
  | "refusal" // safety refusal or block
  | "bad_request"; // the request itself was invalid

const POLICY: Record<ProviderErrorKind, { fallback: boolean; retries: number }> = {
  not_configured: { fallback: true, retries: 0 },
  auth: { fallback: true, retries: 0 },
  quota: { fallback: true, retries: 0 },
  rate_limit: { fallback: true, retries: 2 },
  unavailable: { fallback: true, retries: 2 },
  timeout: { fallback: true, retries: 1 },
  model_unavailable: { fallback: true, retries: 0 },
  malformed: { fallback: true, retries: 1 },
  // Never fall back for these: the request or the content is the problem, not the provider.
  too_long: { fallback: false, retries: 0 },
  refusal: { fallback: false, retries: 0 },
  bad_request: { fallback: false, retries: 0 },
};

export class ProviderError extends Error {
  constructor(
    readonly provider: ProviderId,
    readonly kind: ProviderErrorKind,
    /** Internal detail for logs and the admin dashboard. Never contains credentials or user content. */
    readonly detail = "",
    readonly status?: number,
  ) {
    super(`${provider}: ${kind}${detail ? ` (${detail})` : ""}`);
  }
  get fallback() {
    return POLICY[this.kind].fallback;
  }
  get retries() {
    return POLICY[this.kind].retries;
  }
}

export interface AiProvider {
  id: ProviderId;
  /** True when a credential is present in the environment. */
  configured(): boolean;
  /** The credential's environment variable name (for messages; never the value). */
  envVar: string;
  /** Last 4 characters of the credential, for display. */
  keyHint(): string | null;
  generate<T extends z.ZodType>(req: StructuredRequest<T>, model: string): Promise<StructuredResult<z.infer<T>>>;
  /** Lists models the credential can use. Costs no tokens. */
  listModels(): Promise<string[]>;
  /** Exact input-token count from the provider, where it offers one. */
  countTokens?(system: string, prompt: string, model: string): Promise<number>;
}

/** Remove anything that looks like a credential from text before it is logged or stored. */
export function redact(text: string) {
  return text
    .replace(/sk-[A-Za-z0-9_\-]{8,}/g, "sk-…")
    .replace(/AIza[0-9A-Za-z_\-]{10,}/g, "AIza…")
    .replace(/AQ\.[0-9A-Za-z_\-]{10,}/g, "AQ.…")
    .replace(/(key|token|authorization)=([^&\s]+)/gi, "$1=…")
    .slice(0, 300);
}
