"use client";

import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/** Opens the system share sheet on touch devices, and copies the link everywhere else. */
export function useShare(path: string, title: string) {
  const toast = useToast();
  return async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // Cancelled or unsupported: fall back to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard");
    } catch {
      toast.error(`Copy this link: ${url}`);
    }
  };
}

export function ShareButton({ path, title }: { path: string; title: string }) {
  const share = useShare(path, title);
  return (
    <Button variant="secondary" onClick={share}>
      <Share2 className="h-4 w-4" aria-hidden /> Share
    </Button>
  );
}
