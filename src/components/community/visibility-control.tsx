"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Globe, Lock } from "lucide-react";
import { setVisibility } from "@/actions/community";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { Visibility } from "@/lib/validation";

/** Private/Public switch for an owner's note or deck. */
export function VisibilityControl({
  kind,
  id,
  initial,
  compact,
}: {
  kind: "note" | "deck";
  id: string;
  initial: Visibility;
  compact?: boolean;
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
          toast.success(next === "PUBLIC" ? "Published to the community" : "Now private");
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
        className={cn("inline-flex rounded-lg bg-stone-100 p-0.5 text-sm font-medium", pending && "opacity-60")}
      >
        {(
          [
            ["PRIVATE", "Private", Lock],
            ["PUBLIC", "Public", Globe],
          ] as const
        ).map(([v, label, Icon]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            disabled={pending}
            onClick={() => change(v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md transition-colors",
              compact ? "px-2 py-1 text-xs" : "px-3 py-1.5",
              value === v
                ? v === "PUBLIC"
                  ? "bg-surface text-emerald-700 shadow-xs"
                  : "bg-surface text-ink shadow-xs"
                : "text-muted hover:text-ink",
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
          </button>
        ))}
      </div>
      {value === "PUBLIC" && !compact && (
        <Link href={publicPath} className="text-sm text-accent hover:underline">
          View public page
        </Link>
      )}
    </div>
  );
}
