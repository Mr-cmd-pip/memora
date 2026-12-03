"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteDocument, deleteSummary } from "@/actions/ai";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { useToast } from "@/components/ui/toast";

export function DeleteAiItemButton({ kind, id, compact }: { kind: "document" | "summary"; id: string; compact?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const label = kind === "document" ? "file" : "summary";
  return (
    <ConfirmButton
      variant="ghost"
      size={compact ? "icon" : "md"}
      className="text-red-600 hover:bg-red-50"
      aria-label={`Delete ${label}`}
      title={`Delete this ${label}?`}
      description={
        kind === "document"
          ? "The extracted text is deleted. Flashcards and summaries you already saved from it are kept."
          : "The summary is deleted. The original material and any flashcards you made are kept."
      }
      onConfirm={async () => {
        const res = kind === "document" ? await deleteDocument(id) : await deleteSummary(id);
        if (!res.ok) return toast.error(res.error);
        toast.success(kind === "document" ? "File deleted" : "Summary deleted");
        router.push("/ai");
        router.refresh();
      }}
    >
      <Trash2 className="h-4 w-4" aria-hidden />
      {!compact && "Delete"}
    </ConfirmButton>
  );
}
