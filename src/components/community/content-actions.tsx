"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, MoreHorizontal, Share2, Trash2 } from "lucide-react";
import { deleteDeck } from "@/actions/decks";
import { duplicateNote, trashNote } from "@/actions/notes";
import { TRASH_DAYS } from "@/lib/note-limits";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { ConfirmDialog } from "@/components/ui/confirm-button";
import { useDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useShare } from "./share-button";

const copy = {
  deck: {
    confirm: (title: string) => `Delete “${title}”?`,
    action: "Delete deck",
    confirmLabel: "Delete",
    description: "This deletes the deck and all of its cards. Past study stats (yours and others') are kept. This can't be undone.",
    done: "Deck deleted",
    back: "/decks",
    remove: deleteDeck,
  },
  note: {
    confirm: () => "Move this note to the trash?",
    action: "Move to trash",
    confirmLabel: "Move to trash",
    description: `You can restore it from the trash for ${TRASH_DAYS} days. After that it's deleted for good. If it's public, it stops being visible right away.`,
    done: "Moved to trash",
    back: "/notes",
    remove: trashNote,
  },
};

/** Secondary actions for a note or deck you own: share (when public) and delete, behind "More". */
export function ContentActions({
  kind,
  id,
  title,
  sharePath,
}: {
  kind: "deck" | "note";
  id: string;
  title: string;
  /** Set when the item is public. */
  sharePath?: string;
}) {
  const c = copy[kind];
  const router = useRouter();
  const toast = useToast();
  const confirm = useDialog();
  const [busy, setBusy] = useState(false);
  const share = useShare(sharePath ?? "/", title);

  async function duplicate() {
    const res = await duplicateNote(id).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
    if (!res.ok) return void toast.error(res.error);
    toast.success("Copy created");
    router.push(`/notes/${res.data.id}/edit`);
  }

  function exportNote() {
    // The response is an attachment, so the page stays where it is.
    const a = document.createElement("a");
    a.href = `/api/notes/export?id=${encodeURIComponent(id)}`;
    a.download = "";
    document.body.append(a);
    a.click();
    a.remove();
  }

  async function remove() {
    setBusy(true);
    try {
      const res = await c.remove(id);
      if (res.ok) {
        toast.success(c.done);
        confirm.close();
        router.push(c.back);
      } else toast.error(res.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Menu label="More actions" icon={<MoreHorizontal />} align="end">
        {sharePath && (
          <>
            <MenuItem icon={<Share2 />} onSelect={share}>
              Share
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        {kind === "note" && (
          <>
            <MenuItem icon={<Copy />} onSelect={duplicate}>
              Duplicate
            </MenuItem>
            <MenuItem icon={<Download />} onSelect={exportNote}>
              Export as Markdown
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        <MenuItem icon={<Trash2 />} tone="danger" onSelect={confirm.open}>
          {c.action}
        </MenuItem>
      </Menu>
      <ConfirmDialog
        control={confirm}
        title={c.confirm(title)}
        description={c.description}
        confirmLabel={c.confirmLabel}
        busy={busy}
        onConfirm={remove}
      />
    </>
  );
}
