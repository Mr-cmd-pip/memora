"use client";

import { useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const TAG_RE = /^[\p{L}\p{N} _\-+#.]+$/u;

export function TagInput({
  id,
  value,
  onChange,
  max = 20,
}: {
  id: string;
  value: string[];
  onChange: (tags: string[]) => void;
  max?: number;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  function commit(raw: string) {
    const parts = raw.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return;
    const next = [...value];
    for (const tag of parts) {
      if (tag.length > 32) return setError("Tags can be at most 32 characters");
      if (!TAG_RE.test(tag)) return setError("Use letters, numbers, spaces and - _ + # .");
      if (!next.includes(tag)) next.push(tag);
    }
    if (next.length > max) return setError(`At most ${max} tags`);
    setError(null);
    onChange(next);
    setDraft("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commit(draft);
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div>
      <div
        className={cn(
          "flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border bg-surface px-2 py-1.5",
          "transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20",
          error ? "border-danger" : "border-faint hover:border-muted",
        )}
      >
        {value.map((tag) => (
          <span key={tag} className="inline-flex items-center gap-1 rounded-md bg-accent-soft py-0.5 pr-1 pl-2 text-xs font-medium text-accent">
            #{tag}
            <button
              type="button"
              onClick={() => onChange(value.filter((t) => t !== tag))}
              className="-my-1 inline-flex h-6 w-6 items-center justify-center rounded hover:bg-accent/10"
              aria-label={`Remove tag ${tag}`}
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => {
            setError(null);
            setDraft(e.target.value);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => commit(draft)}
          placeholder={value.length ? "" : "Add tags, press Enter"}
          className="min-w-24 flex-1 bg-transparent px-1 py-0.5 text-base outline-none placeholder:text-muted sm:text-sm"
          aria-invalid={!!error}
        />
      </div>
      {error && <p className="mt-1.5 text-sm text-danger">{error}</p>}
    </div>
  );
}
