"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Share2, Trash2 } from "lucide-react";
import { deleteDeck } from "@/actions/decks";
import { deleteNote } from "@/actions/notes";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { ConfirmDialog } from "@/components/ui/confirm-button";
import { useDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { useShare } from "./share-button";

const copy = {
  deck: {
    confirm: (title: string) => `Delete “${title}”?`,
    description: "This deletes the deck and all of its cards. Past study stats (yours and others') are kept. This can't be undone.",
    done: "Deck deleted",
    back: "/decks",
    remove: deleteDeck,
  },
  note: {
    confirm: () => "Delete this note?",
    description: "This permanently deletes the note. This can't be undone.",
    done: "Note deleted",
    back: "/notes",
    remove: deleteNote,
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
        <MenuItem icon={<Trash2 />} tone="danger" onSelect={confirm.open}>
          Delete {kind}
        </MenuItem>
      </Menu>
      <ConfirmDialog
        control={confirm}
        title={c.confirm(title)}
        description={c.description}
        busy={busy}
        onConfirm={remove}
      />
    </>
  );
}
