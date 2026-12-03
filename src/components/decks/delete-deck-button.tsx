"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteDeck } from "@/actions/decks";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { useToast } from "@/components/ui/toast";

export function DeleteDeckButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const toast = useToast();
  return (
    <ConfirmButton
      title={`Delete “${title}”?`}
      description="This deletes the deck and all of its cards. Past study stats (yours and others') are kept. This can't be undone."
      onConfirm={async () => {
        const res = await deleteDeck(id);
        if (res.ok) {
          toast.success("Deck deleted");
          router.push("/decks");
        } else toast.error(res.error);
      }}
    >
      <Trash2 className="h-4 w-4" aria-hidden /> Delete
    </ConfirmButton>
  );
}
