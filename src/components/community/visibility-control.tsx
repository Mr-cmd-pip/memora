"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Globe, Link2, Lock } from "lucide-react";
import { setVisibility } from "@/actions/community";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { Visibility } from "@/lib/validation";

const OPTIONS = [
  ["PRIVATE", "Private", Lock, "Only you"],
  ["UNLISTED", "Unlisted", Link2, "Anyone with the link, not listed in Explore"],
  ["PUBLIC", "Public", Globe, "Listed in Explore and on your profile"],
] as const;

const DONE: Record<Visibility, string> = {
  PRIVATE: "Now private",
  UNLISTED: "Unlisted: anyone with the link can open it",
  PUBLIC: "Published to the community",
};

/** Private / Unlisted / Public switch for an owner's note or deck. */
export function VisibilityControl({
  kind,
  id,
  initial,
  compact,
  removed,
}: {
  kind: "note" | "deck";
  id: string;
  initial: Visibility;
  compact?: boolean;
  /** Removed by a moderator: it can only be private. */
  removed?: boolean;
}) {
  const toast = useToast();
  const [value, setValue] = useState<Visibility>(initial);
  const [pending, start] = useTransition();
  const publicPath = kind === "note" ? `/n/${id}` : `/d/${id}`;

  function change(next: Visibility) {
    if (next === value) return;
    start(async () => {
      try {
        const res = await setVisibility(kind, id, next);
        if (res.ok) {
          setValue(res.data.visibility);
          toast.success(DONE[res.data.visibility]);
        } else toast.error(res.error);
      } catch {
        toast.error("Couldn't change visibility. Try again.");
      }
    });
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", compact && "gap-1.5")}>
      <div
        role="radiogroup"
        aria-label="Visibility"
        className={cn("inline-flex rounded-lg bg-sunken p-0.5 text-sm font-medium", pending && "opacity-60")}
        onKeyDown={(e) => {
          // Radio-group keyboard pattern: arrows move the selection.
          const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
          if (!step || pending) return;
          e.preventDefault();
          const i = OPTIONS.findIndex(([v]) => v === value);
          const next = OPTIONS[(i + step + OPTIONS.length) % OPTIONS.length]![0];
          change(next);
          const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]");
          buttons[OPTIONS.findIndex(([v]) => v === next)]?.focus();
        }}
      >
        {OPTIONS.map(([v, label, Icon, hint]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            tabIndex={value === v ? 0 : -1}
            title={hint}
            disabled={pending || (removed && v !== "PRIVATE")}
            onClick={() => change(v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md transition-colors",
              compact ? "px-2 py-1 text-xs max-sm:py-2.5" : "px-3 py-1.5 max-sm:py-2.5",
              value === v
                ? v === "PUBLIC"
                  ? "bg-surface text-success-ink shadow-xs"
                  : "bg-surface text-ink shadow-xs"
                : "text-muted hover:text-ink",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
          </button>
        ))}
      </div>
      {!compact && (
        <p className="w-full text-xs text-muted">
          {removed ? "A moderator removed this from the community, so it can only be private." : OPTIONS.find(([v]) => v === value)![3]}.
        </p>
      )}
      {value !== "PRIVATE" && !compact && !removed && (
        <Link href={publicPath} className="text-sm text-accent hover:underline">
          {value === "PUBLIC" ? "View public page" : "View shared page"}
        </Link>
      )}
    </div>
  );
}
