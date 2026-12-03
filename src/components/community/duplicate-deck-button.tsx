"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useState } from "react";
import { CopyPlus } from "lucide-react";
import { duplicateDeck } from "@/actions/community";
import { Button, buttonClass } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function DuplicateDeckButton({ id, signedIn }: { id: string; signedIn: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (!signedIn) {
    return (
      <Link href={`/login?next=${encodeURIComponent(pathname)}`} className={buttonClass({ variant: "secondary" })}>
        <CopyPlus className="h-4 w-4" aria-hidden /> Copy to my decks
      </Link>
    );
  }

  async function run() {
    setBusy(true);
    try {
      const res = await duplicateDeck(id);
      if (res.ok) {
        toast.success("Copied to your decks");
        router.push(`/decks/${res.data.id}`);
      } else toast.error(res.error);
    } catch {
      toast.error("Couldn't copy the deck. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" onClick={run} loading={busy}>
      <CopyPlus className="h-4 w-4" aria-hidden /> Copy to my decks
    </Button>
  );
}
