"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { BookmarkMinus } from "lucide-react";
import { toggleSave } from "@/actions/community";
import { useToast } from "@/components/ui/toast";

export function UnsaveButton({ kind, id }: { kind: "note" | "deck"; id: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await toggleSave(kind, id);
          if (res.ok) {
            toast.success("Removed from saved");
            router.refresh();
          } else toast.error(res.error);
        })
      }
      className="touch relative z-10 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted hover:bg-sunken hover:text-ink disabled:opacity-50"
    >
      <BookmarkMinus className="h-3.5 w-3.5" aria-hidden /> Remove
    </button>
  );
}
