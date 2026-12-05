"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { EyeOff, RotateCcw, Sparkles, X } from "lucide-react";
import { moderateItem, setFeatured } from "@/actions/moderation";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { useToast } from "@/components/ui/toast";

type Kind = "note" | "deck";

/** Remove/restore, dismiss reports, and feature/unfeature. Only rendered for administrators. */
export function ModerationActions({
  kind,
  id,
  removed,
  featured,
  listed,
  openReports,
  size = "sm",
}: {
  kind: Kind;
  id: string;
  removed: boolean;
  featured: boolean;
  /** Public and not removed: the only items that can be featured. */
  listed: boolean;
  openReports: number;
  size?: "sm" | "md";
}) {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [isFeatured, setIsFeatured] = useState(featured);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          toast.success(done);
          router.refresh();
        } else toast.error(res.error ?? "That action didn't go through. Please try again.");
      } catch {
        toast.error("Couldn't complete that. Try again.");
      }
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {removed ? (
        <Button size={size} variant="secondary" loading={pending} onClick={() => run(() => moderateItem(kind, id, "restore"), "Restored")}>
          <RotateCcw className="h-4 w-4" aria-hidden /> Restore
        </Button>
      ) : (
        <ConfirmButton
          size={size}
          variant="danger-ghost"
          title={`Remove this ${kind} from the community?`}
          description="It disappears from Explore, profiles and shared links. The owner keeps it privately and can't share it again until you restore it. Open reports are marked as reviewed."
          confirmLabel="Remove"
          onConfirm={() => run(() => moderateItem(kind, id, "remove"), "Removed from the community")}
        >
          <EyeOff className="h-4 w-4" aria-hidden /> Remove
        </ConfirmButton>
      )}
      {openReports > 0 && (
        <Button size={size} variant="ghost" loading={pending} onClick={() => run(() => moderateItem(kind, id, "dismiss"), "Reports dismissed")}>
          <X className="h-4 w-4" aria-hidden /> Dismiss {openReports === 1 ? "report" : `${openReports} reports`}
        </Button>
      )}
      {(listed || isFeatured) && (
        <Button
          size={size}
          variant="ghost"
          loading={pending}
          aria-pressed={isFeatured}
          onClick={() =>
            run(async () => {
              const res = await setFeatured(kind, id, !isFeatured);
              if (res.ok) setIsFeatured(res.data.featured);
              return res;
            }, isFeatured ? "No longer featured" : "Featured on Explore")
          }
        >
          <Sparkles className="h-4 w-4" aria-hidden /> {isFeatured ? "Unfeature" : "Feature"}
        </Button>
      )}
    </div>
  );
}
