"use client";

import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export type AiMode = "economy" | "balanced" | "comprehensive";

const MODES: { value: AiMode; label: string; hint: string }[] = [
  { value: "economy", label: "Economy", hint: "Fastest and lowest cost. Good for simple material." },
  { value: "balanced", label: "Balanced", hint: "Recommended. Good quality at a sensible cost." },
  { value: "comprehensive", label: "Comprehensive", hint: "Most capable model. Uses noticeably more of your allowance." },
];

export function ModePicker({ value, onChange, disabled }: { value: AiMode; onChange: (m: AiMode) => void; disabled?: boolean }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-ink">Quality mode</legend>
      <div className="grid gap-1.5">
        {MODES.map((m) => (
          <label
            key={m.value}
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm",
              value === m.value ? "border-accent bg-accent-soft/50" : "border-line hover:bg-canvas",
            )}
          >
            <input
              type="radio"
              name="ai-mode"
              value={m.value}
              checked={value === m.value}
              onChange={() => onChange(m.value)}
              disabled={disabled}
              className="mt-0.5 accent-[var(--color-accent)]"
            />
            <span>
              <span className="font-medium">{m.label}</span>
              <span className="block text-xs text-muted">{m.hint}</span>
            </span>
          </label>
        ))}
      </div>
      {value === "comprehensive" && (
        <p className="mt-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-xs text-warning-ink" role="note">
          Comprehensive mode uses a larger model and can use several times more tokens than Balanced.
        </p>
      )}
    </fieldset>
  );
}

/** Tells users their material is sent to an external AI provider. */
export function AiProviderNotice({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-xs text-muted", className)}>
      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        The selected text is sent to an external AI service (Google Gemini, or Anthropic Claude as a backup) to process it.
        Don&apos;t include passwords or sensitive personal information.
      </span>
    </p>
  );
}
