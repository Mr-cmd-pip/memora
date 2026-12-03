"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteNote } from "@/actions/notes";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { useToast } from "@/components/ui/toast";

export function DeleteNoteButton({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  return (
    <ConfirmButton
      title="Delete this note?"
      description="This permanently deletes the note. This can't be undone."
      onConfirm={async () => {
        const res = await deleteNote(id);
        if (res.ok) {
          toast.success("Note deleted");
          router.push("/notes");
        } else toast.error(res.error);
      }}
    >
      <Trash2 className="h-4 w-4" aria-hidden /> Delete
    </ConfirmButton>
  );
}
