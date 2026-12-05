"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Folder, FolderInput, FolderPlus, Inbox, MoreHorizontal, NotebookText, Pencil, Star, Trash2 } from "lucide-react";
import { createFolder, deleteFolder, moveFolder, renameFolder } from "@/actions/notes";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { FormError, Input, inputClass } from "@/components/ui/field";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { MAX_FOLDER_DEPTH, flatten, type FolderNode } from "@/lib/folders";
import { cn } from "@/lib/utils";

export type NavCounts = { all: number; favorites: number; unfiled: number; trash: number; byFolder: Record<string, number> };

/** Where the list is: a view or a folder. */
export type NavCurrent = { view: "all" | "favorites" | "unfiled" | "trash" } | { folder: string };

type Editing =
  | { kind: "create"; parentId: string | null }
  | { kind: "rename"; folder: FolderNode }
  | { kind: "move"; folder: FolderNode }
  | null;

export function FolderNav({ tree, counts, current }: { tree: FolderNode[]; counts: NavCounts; current: NavCurrent }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<FolderNode | null>(null);
  const [error, setError] = useState("");
  const editDialog = useDialog();
  const deleteDialog = useDialog();
  const inputId = useId();
  const all = flatten(tree);

  const isView = (v: string) => "view" in current && current.view === v;

  function open(e: Editing) {
    setEditing(e);
    setError("");
    editDialog.open();
  }

  function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!editing) return;
    const data = new FormData(ev.currentTarget);
    start(async () => {
      let createdId: string | null = null;
      let res;
      if (editing.kind === "create") {
        const r = await createFolder(String(data.get("name") ?? ""), editing.parentId);
        if (r.ok) createdId = r.data.id;
        res = r;
      } else if (editing.kind === "rename") res = await renameFolder(editing.folder.id, String(data.get("name") ?? ""));
      else res = await moveFolder(editing.folder.id, String(data.get("parent") ?? "") || null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      editDialog.close();
      toast.success(editing.kind === "create" ? "Folder created" : editing.kind === "rename" ? "Folder renamed" : "Folder moved");
      if (createdId) router.push(`/notes?folder=${createdId}`);
      else router.refresh();
    });
  }

  function remove() {
    const f = deleting;
    if (!f) return;
    start(async () => {
      const res = await deleteFolder(f.id);
      deleteDialog.close();
      if (!res.ok) return void toast.error(res.error);
      toast.success("Folder deleted");
      if ("folder" in current && current.folder === f.id) router.push(f.parentId ? `/notes?folder=${f.parentId}` : "/notes");
      else router.refresh();
    });
  }

  // Folders a folder may move into: not itself or anything inside it.
  const moveTargets = (f: FolderNode) => {
    const inside = new Set(flatten([f]).map((x) => x.id));
    return all.filter((x) => !inside.has(x.id));
  };

  return (
    <nav aria-label="Notes" className="space-y-5 text-sm">
      <ul className="space-y-0.5">
        <NavLink href="/notes" active={isView("all")} icon={<NotebookText />} count={counts.all}>
          All notes
        </NavLink>
        <NavLink href="/notes?view=favorites" active={isView("favorites")} icon={<Star />} count={counts.favorites}>
          Favorites
        </NavLink>
        <NavLink href="/notes?view=unfiled" active={isView("unfiled")} icon={<Inbox />} count={counts.unfiled}>
          Not in a folder
        </NavLink>
        <NavLink href="/notes?view=trash" active={isView("trash")} icon={<Trash2 />} count={counts.trash}>
          Trash
        </NavLink>
      </ul>

      <div>
        <div className="mb-1 flex items-center justify-between gap-2 px-2">
          <h2 className="text-xs font-semibold tracking-wide text-muted uppercase">Folders</h2>
          <button
            type="button"
            className="toolbar-button text-muted"
            aria-label="New folder"
            title="New folder"
            onClick={() => open({ kind: "create", parentId: null })}
          >
            <FolderPlus className="h-4 w-4" aria-hidden />
          </button>
        </div>
        {tree.length === 0 ? (
          <p className="px-2 text-xs text-muted">Group notes by course, unit or project.</p>
        ) : (
          <FolderList
            nodes={tree}
            counts={counts.byFolder}
            current={"folder" in current ? current.folder : null}
            onCreate={(parentId) => open({ kind: "create", parentId })}
            onRename={(folder) => open({ kind: "rename", folder })}
            onMove={(folder) => open({ kind: "move", folder })}
            onDelete={(f) => {
              setDeleting(f);
              deleteDialog.open();
            }}
          />
        )}
      </div>

      <Dialog
        control={editDialog}
        title={
          editing?.kind === "create"
            ? editing.parentId
              ? `New folder in “${all.find((f) => f.id === editing.parentId)?.name ?? ""}”`
              : "New folder"
            : editing?.kind === "rename"
              ? "Rename folder"
              : editing
                ? `Move “${editing.folder.name}”`
                : ""
        }
      >
        {editing && (
          <form onSubmit={submit} className="space-y-4" key={`${editing.kind}-${"folder" in editing ? editing.folder.id : editing.parentId}`}>
            {editing.kind === "move" ? (
              <div>
                <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink">
                  Move into
                </label>
                <select id={inputId} name="parent" defaultValue={editing.folder.parentId ?? ""} className={cn(inputClass, "h-10")}>
                  <option value="">Top level</option>
                  {moveTargets(editing.folder).map((f) => (
                    <option key={f.id} value={f.id}>
                      {" ".repeat(f.depth)}
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-ink">
                  Name
                </label>
                <Input
                  id={inputId}
                  name="name"
                  required
                  maxLength={60}
                  autoComplete="off"
                  autoFocus
                  defaultValue={editing.kind === "rename" ? editing.folder.name : ""}
                  aria-invalid={!!error}
                  aria-describedby={error ? `${inputId}-error` : undefined}
                />
              </div>
            )}
            <div id={`${inputId}-error`}>
              <FormError message={error} />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={editDialog.close} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                {editing.kind === "create" ? "Create" : editing.kind === "rename" ? "Rename" : "Move"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <ConfirmDialog
        control={deleteDialog}
        title={`Delete the folder “${deleting?.name ?? ""}”?`}
        description="Notes and folders inside it move up one level. No notes are deleted."
        confirmLabel="Delete folder"
        busy={pending}
        onConfirm={remove}
      />
    </nav>
  );
}

function NavLink({ href, active, icon, count, children }: { href: string; active: boolean; icon: ReactNode; count?: number; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "touch-target flex min-h-9 items-center gap-2 rounded-lg px-2 py-1.5 transition-colors [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0",
          active ? "bg-accent-soft font-medium text-accent" : "text-ink-soft hover:bg-sunken hover:text-ink",
        )}
      >
        <span aria-hidden>{icon}</span>
        <span className="min-w-0 flex-1 truncate">{children}</span>
        {count !== undefined && <span className="text-xs text-muted tabular-nums">{count}</span>}
      </Link>
    </li>
  );
}

function FolderList({
  nodes,
  counts,
  current,
  onCreate,
  onRename,
  onMove,
  onDelete,
}: {
  nodes: FolderNode[];
  counts: Record<string, number>;
  current: string | null;
  onCreate: (parentId: string) => void;
  onRename: (f: FolderNode) => void;
  onMove: (f: FolderNode) => void;
  onDelete: (f: FolderNode) => void;
}) {
  return (
    <ul className="space-y-0.5">
      {nodes.map((f) => (
        <li key={f.id}>
          <div
            className={cn(
              "group flex items-center rounded-lg transition-colors",
              current === f.id ? "bg-accent-soft" : "hover:bg-sunken",
            )}
          >
            <Link
              href={`/notes?folder=${f.id}`}
              aria-current={current === f.id ? "page" : undefined}
              className={cn(
                "touch-target flex min-h-9 min-w-0 flex-1 items-center gap-2 py-1.5 pr-1 pl-2",
                current === f.id ? "font-medium text-accent" : "text-ink-soft hover:text-ink",
              )}
            >
              <Folder className="h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="text-xs text-muted tabular-nums">{counts[f.id] ?? 0}</span>
            </Link>
            <Menu label={`Folder actions for “${f.name}”`} icon={<MoreHorizontal />} align="end" variant="ghost" size="sm">
              {f.depth + 1 < MAX_FOLDER_DEPTH && (
                <MenuItem icon={<FolderPlus />} onSelect={() => onCreate(f.id)}>
                  New folder inside
                </MenuItem>
              )}
              <MenuItem icon={<Pencil />} onSelect={() => onRename(f)}>
                Rename
              </MenuItem>
              <MenuItem icon={<FolderInput />} onSelect={() => onMove(f)}>
                Move…
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Trash2 />} tone="danger" onSelect={() => onDelete(f)}>
                Delete folder
              </MenuItem>
            </Menu>
          </div>
          {f.children.length > 0 && (
            <div className="ml-4 border-l border-line pl-1">
              <FolderList
                nodes={f.children}
                counts={counts}
                current={current}
                onCreate={onCreate}
                onRename={onRename}
                onMove={onMove}
                onDelete={onDelete}
              />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
