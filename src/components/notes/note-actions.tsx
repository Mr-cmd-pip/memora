"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { ArchiveRestore, Copy, Download, FolderInput, MoreHorizontal, Pencil, Pin, PinOff, Star, Trash2 } from "lucide-react";
import { deleteNoteForever, duplicateNote, emptyTrash, moveNote, restoreNote, setFavorite, setPinned, trashNote } from "@/actions/notes";
import { Button } from "@/components/ui/button";
import { ConfirmButton, ConfirmDialog } from "@/components/ui/confirm-button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import type { FolderNode } from "@/lib/folders";
import { TRASH_DAYS } from "@/lib/note-limits";
import { cn } from "@/lib/utils";

type Result = { ok: true } | { ok: false; error: string };

function useAct() {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<Result>, done?: string, undo?: () => void) =>
    start(async () => {
      const res = await fn().catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
      if (!res.ok) {
        undo?.();
        toast.error(res.error);
      } else {
        if (done) toast.success(done);
        router.refresh();
      }
    });
  return { act, pending, router };
}

/** Download through a temporary link: the response is an attachment, so the page stays put. */
function downloadNote(id: string) {
  const a = document.createElement("a");
  a.href = `/api/notes/export?id=${encodeURIComponent(id)}`;
  a.download = "";
  document.body.append(a);
  a.click();
  a.remove();
}

/** Pin, favorite and the "More" menu on a note card. */
export function NoteActions({
  note,
  folders,
}: {
  note: { id: string; title: string; pinned: boolean; favorite: boolean; folderId: string | null; isDraft: boolean };
  folders: FolderNode[];
}) {
  const { act, pending, router } = useAct();
  // Optimistic: the icon flips at once and flips back if the request fails.
  const [pinned, setPinnedState] = useState(note.pinned);
  const [favorite, setFavoriteState] = useState(note.favorite);
  const moveDialog = useDialog();
  const trashDialog = useDialog();
  const selectId = useId();
  const [target, setTarget] = useState(note.folderId ?? "");
  const name = note.title || "Untitled note";

  return (
    <div className="flex items-center">
      <button
        type="button"
        className="toolbar-button text-muted"
        aria-pressed={pinned}
        aria-label={`Pin “${name}”`}
        title={pinned ? "Unpin" : "Pin to the top"}
        onClick={() => {
          setPinnedState(!pinned);
          act(() => setPinned(note.id, !pinned), undefined, () => setPinnedState(pinned));
        }}
      >
        {pinned ? <Pin className="h-4 w-4 fill-current text-accent" aria-hidden /> : <Pin className="h-4 w-4" aria-hidden />}
      </button>
      <button
        type="button"
        className="toolbar-button text-muted"
        aria-pressed={favorite}
        aria-label={`Favorite “${name}”`}
        title={favorite ? "Remove from favorites" : "Add to favorites"}
        onClick={() => {
          setFavoriteState(!favorite);
          act(() => setFavorite(note.id, !favorite), undefined, () => setFavoriteState(favorite));
        }}
      >
        <Star className={cn("h-4 w-4", favorite && "fill-warning text-warning-ink")} aria-hidden />
      </button>
      <Menu label={`More actions for “${name}”`} icon={<MoreHorizontal />} align="end" variant="ghost" size="sm">
        <MenuItem icon={<Pencil />} onSelect={() => router.push(`/notes/${note.id}/edit`)}>
          Edit
        </MenuItem>
        <MenuItem
          icon={<Copy />}
          onSelect={() =>
            act(async () => {
              const res = await duplicateNote(note.id);
              if (res.ok) router.push(`/notes/${res.data.id}/edit`);
              return res;
            }, "Copy created")
          }
        >
          Duplicate
        </MenuItem>
        <MenuItem icon={<FolderInput />} onSelect={moveDialog.open}>
          Move to folder…
        </MenuItem>
        <MenuItem icon={<Download />} onSelect={() => downloadNote(note.id)}>
          Export as Markdown
        </MenuItem>
        {pinned && (
          <MenuItem
            icon={<PinOff />}
            onSelect={() => {
              setPinnedState(false);
              act(() => setPinned(note.id, false), undefined, () => setPinnedState(true));
            }}
          >
            Unpin
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem icon={<Trash2 />} tone="danger" onSelect={trashDialog.open}>
          Move to trash
        </MenuItem>
      </Menu>

      <Dialog
        control={moveDialog}
        title={`Move “${name}”`}
        footer={
          <>
            <Button variant="secondary" onClick={moveDialog.close}>
              Cancel
            </Button>
            <Button
              loading={pending}
              onClick={() => {
                moveDialog.close();
                act(() => moveNote(note.id, target || null), "Note moved");
              }}
            >
              Move
            </Button>
          </>
        }
      >
        <label htmlFor={selectId} className="mb-1.5 block text-sm font-medium text-ink">
          Folder
        </label>
        <select id={selectId} value={target} onChange={(e) => setTarget(e.target.value)} className={cn(inputClass, "h-10")}>
          <option value="">No folder</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {" ".repeat(f.depth)}
              {f.name}
            </option>
          ))}
        </select>
        {folders.length === 0 && <p className="mt-2 text-xs text-muted">You have no folders yet. Create one from the sidebar.</p>}
      </Dialog>

      <ConfirmDialog
        control={trashDialog}
        title={`Move “${name}” to the trash?`}
        description={`You can restore it from the trash for ${TRASH_DAYS} days.`}
        confirmLabel="Move to trash"
        busy={pending}
        onConfirm={() => {
          trashDialog.close();
          act(() => trashNote(note.id), "Moved to trash");
        }}
      />
    </div>
  );
}

/** Restore or permanently delete a note in the trash. */
export function TrashActions({ id, title }: { id: string; title: string }) {
  const { act, pending } = useAct();
  const name = title || "Untitled note";
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant="ghost" loading={pending} onClick={() => act(() => restoreNote(id), "Note restored")}>
        <ArchiveRestore className="h-4 w-4" aria-hidden /> Restore
        <span className="sr-only"> “{name}”</span>
      </Button>
      <ConfirmButton
        size="sm"
        variant="danger-ghost"
        title={`Delete “${name}” forever?`}
        description="This can't be undone."
        confirmLabel="Delete forever"
        aria-label={`Delete “${name}” forever`}
        onConfirm={() => act(() => deleteNoteForever(id), "Note deleted")}
      >
        Delete
      </ConfirmButton>
    </div>
  );
}

export function EmptyTrashButton({ count }: { count: number }) {
  const { act } = useAct();
  return (
    <ConfirmButton
      variant="danger-ghost"
      title="Empty the trash?"
      description={`This permanently deletes ${count === 1 ? "1 note" : `${count} notes`}. This can't be undone.`}
      confirmLabel="Empty trash"
      onConfirm={() =>
        act(async () => {
          const res = await emptyTrash();
          return res.ok ? { ok: true } : res;
        }, "Trash emptied")
      }
    >
      <Trash2 className="h-4 w-4" aria-hidden /> Empty trash
    </ConfirmButton>
  );
}
