"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ownNote } from "@/lib/community";
import { pruneTags, tagConnections } from "@/lib/tags";
import { CATEGORIES, fieldErrors, noteSchema, type ActionResult, type NoteInput } from "@/lib/validation";
import { limit, retryMessage } from "@/lib/rate-limit";
import { excerptOf } from "@/lib/note-text";
import { MAX_FOLDERS, MAX_FOLDER_DEPTH, depthOf, isAncestor, subtreeHeight, type FlatFolder } from "@/lib/folders";

import { MAX_IMPORT_BATCH, TRASH_DAYS } from "@/lib/note-limits";

const idSchema = z.string().min(1).max(64);

function refreshLists() {
  revalidatePath("/notes");
  revalidatePath("/dashboard");
}

async function rateLimited(userId: string) {
  const rl = limit("write", userId);
  return rl.ok ? null : ({ ok: false, error: retryMessage(rl, "You're doing that too often") } as const);
}

/** A folder id the user owns, or null. Throws on a folder that isn't theirs. */
async function ownFolderId(userId: string, folderId: string | null | undefined) {
  if (!folderId) return null;
  const f = await db.folder.findFirst({ where: { id: folderId, userId }, select: { id: true } });
  if (!f) throw new Error("folder");
  return f.id;
}

/** Delete trashed notes older than TRASH_DAYS. Runs from actions (never while rendering). */
async function purgeExpiredTrash(userId: string) {
  const cutoff = new Date(Date.now() - TRASH_DAYS * 86400000);
  const { count } = await db.note.deleteMany({ where: { userId, deletedAt: { lt: cutoff } } });
  if (count) await pruneTags();
}

/* ------------------------------------------------------------------ saving */

export type SaveResult =
  | { ok: true; data: { id: string; updatedAt: string; isDraft: boolean } }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; conflict?: { updatedAt: string }; gone?: boolean };

/**
 * Autosave. Creates the note on the first save (id = null), then updates it.
 * `publish` turns a draft into a saved note. `baseUpdatedAt` is the version the editor started from:
 * if the note has changed since (another tab or device), nothing is written and a conflict is returned.
 */
export async function saveNote(
  id: string | null,
  input: NoteInput & { folderId?: string | null },
  options: { publish?: boolean; baseUpdatedAt?: string | null; force?: boolean } = {},
): Promise<SaveResult> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    return { ok: false, error: Object.values(errors)[0] ?? "Invalid note", fieldErrors: errors };
  }
  const { tags, ...rest } = parsed.data;
  const publish = !!options.publish;
  if (publish && !rest.title) {
    return { ok: false, error: "Give your note a title before saving", fieldErrors: { title: "Title is required" } };
  }
  let folderId: string | null;
  try {
    folderId = await ownFolderId(user.id, input.folderId);
  } catch {
    return { ok: false, error: "That folder no longer exists", fieldErrors: { folderId: "Choose another folder" } };
  }
  const fields = { ...rest, excerpt: excerptOf(rest.content), folderId };
  const connections = await tagConnections(tags);

  if (!id) {
    const note = await db.note.create({ data: { ...fields, userId: user.id, isDraft: !publish, tags: { create: connections } } });
    if (publish) refreshLists();
    return { ok: true, data: { id: note.id, updatedAt: note.updatedAt.toISOString(), isDraft: note.isDraft } };
  }

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.note.findFirst({ where: { id, userId: user.id }, select: { updatedAt: true, deletedAt: true } });
    if (!existing) return { ok: false as const, error: "This note was deleted.", gone: true };
    if (existing.deletedAt) return { ok: false as const, error: "This note was moved to the trash.", gone: true };
    if (!options.force && options.baseUpdatedAt && existing.updatedAt.toISOString() !== options.baseUpdatedAt) {
      return {
        ok: false as const,
        error: "This note was changed somewhere else since you opened it.",
        conflict: { updatedAt: existing.updatedAt.toISOString() },
      };
    }
    await tx.noteTag.deleteMany({ where: { noteId: id } });
    const note = await tx.note.update({
      where: { id },
      data: { ...fields, ...(publish ? { isDraft: false } : {}), tags: { create: connections } },
    });
    return { ok: true as const, data: { id: note.id, updatedAt: note.updatedAt.toISOString(), isDraft: note.isDraft } };
  });

  // Autosaves don't revalidate: refreshing the current route mid-typing would re-render the editor.
  // Every page here is dynamic, so lists pick up changes on the next visit anyway.
  if (result.ok && publish) refreshLists();
  return result;
}

/** The current saved copy, for resolving a conflict ("load theirs"). */
export async function loadNote(id: string): Promise<ActionResult<{ updatedAt: string; isDraft: boolean; title: string; description: string; subject: string; category: string; content: string; tags: string[]; folderId: string | null }>> {
  const user = await requireUser();
  const note = await db.note.findFirst({ where: { id, ...ownNote(user.id) }, include: { tags: { include: { tag: true } } } });
  if (!note) return { ok: false, error: "Note not found" };
  return {
    ok: true,
    data: {
      updatedAt: note.updatedAt.toISOString(),
      isDraft: note.isDraft,
      title: note.title,
      description: note.description,
      subject: note.subject,
      category: note.category,
      content: note.content,
      tags: note.tags.map((t) => t.tag.name).sort(),
      folderId: note.folderId,
    },
  };
}

/* ------------------------------------------------------------------ pin, favorite, move (never touch updatedAt) */

async function setFlag(id: string, data: (existing: { updatedAt: Date }) => Prisma.NoteUpdateInput): Promise<ActionResult> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  if (!idSchema.safeParse(id).success) return { ok: false, error: "Note not found" };
  const existing = await db.note.findFirst({ where: { id, ...ownNote(user.id) }, select: { updatedAt: true } });
  if (!existing) return { ok: false, error: "Note not found" };
  // Passing updatedAt explicitly keeps it: organizing a note isn't editing it.
  await db.note.update({ where: { id }, data: { ...data(existing), updatedAt: existing.updatedAt } });
  refreshLists();
  return { ok: true };
}

export async function setPinned(id: string, pinned: boolean) {
  return setFlag(id, () => ({ pinnedAt: pinned ? new Date() : null }));
}

export async function setFavorite(id: string, favorite: boolean) {
  return setFlag(id, () => ({ favoritedAt: favorite ? new Date() : null }));
}

export async function moveNote(id: string, folderId: string | null): Promise<ActionResult> {
  const user = await requireUser();
  let target: string | null;
  try {
    target = await ownFolderId(user.id, folderId);
  } catch {
    return { ok: false, error: "That folder no longer exists" };
  }
  return setFlag(id, () => (target ? { folder: { connect: { id: target } } } : { folder: { disconnect: true } }));
}

/* ------------------------------------------------------------------ trash */

export async function trashNote(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const existing = await db.note.findFirst({ where: { id, ...ownNote(user.id) }, select: { updatedAt: true } });
  if (!existing) return { ok: false, error: "Note not found" };
  await db.note.update({ where: { id }, data: { deletedAt: new Date(), pinnedAt: null, updatedAt: existing.updatedAt } });
  await db.recentOpen.deleteMany({ where: { userId: user.id, kind: "note", itemId: id } });
  await purgeExpiredTrash(user.id);
  refreshLists();
  revalidatePath(`/n/${id}`);
  revalidatePath("/explore");
  return { ok: true };
}

export async function restoreNote(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const existing = await db.note.findFirst({
    // Past the trash period it's about to be purged, so it can't come back.
    where: { id, userId: user.id, deletedAt: { gte: new Date(Date.now() - TRASH_DAYS * 86400000) } },
    select: { updatedAt: true },
  });
  if (!existing) return { ok: false, error: "Note not found in the trash" };
  await db.note.update({ where: { id }, data: { deletedAt: null, updatedAt: existing.updatedAt } });
  refreshLists();
  revalidatePath(`/n/${id}`);
  revalidatePath("/explore");
  return { ok: true };
}

/** Permanently delete one note from the trash. */
export async function deleteNoteForever(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const { count } = await db.note.deleteMany({ where: { id, userId: user.id, deletedAt: { not: null } } });
  if (count === 0) return { ok: false, error: "Note not found in the trash" };
  await pruneTags();
  refreshLists();
  return { ok: true };
}

export async function emptyTrash(): Promise<ActionResult<{ count: number }>> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const { count } = await db.note.deleteMany({ where: { userId: user.id, deletedAt: { not: null } } });
  if (count) await pruneTags();
  refreshLists();
  return { ok: true, data: { count } };
}

/* ------------------------------------------------------------------ duplicate */

export async function duplicateNote(id: string): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const src = await db.note.findFirst({ where: { id, ...ownNote(user.id) }, include: { tags: { select: { tagId: true } } } });
  if (!src) return { ok: false, error: "Note not found" };
  const copy = await db.note.create({
    data: {
      userId: user.id,
      title: `${src.title || "Untitled note"} (copy)`.slice(0, 200),
      description: src.description,
      subject: src.subject,
      category: src.category,
      content: src.content,
      excerpt: excerptOf(src.content),
      // A copy is always private, and not pinned or favorited.
      isDraft: src.isDraft,
      folderId: src.folderId,
      tags: { create: src.tags.map((t) => ({ tag: { connect: { id: t.tagId } } })) },
    },
  });
  refreshLists();
  return { ok: true, data: { id: copy.id } };
}

/* ------------------------------------------------------------------ import */

const importSchema = z
  .array(
    noteSchema.extend({
      category: z.string().max(40),
      folder: z.array(z.string().trim().min(1).max(60)).max(MAX_FOLDER_DEPTH),
    }),
  )
  .min(1)
  .max(MAX_IMPORT_BATCH);

/** Create notes from parsed files (the browser reads the files and sends them in batches). */
export async function importNotes(input: unknown, intoFolderId: string | null = null): Promise<ActionResult<{ count: number }>> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const which = typeof issue?.path[0] === "number" ? `File ${issue.path[0] + 1}: ` : "";
    return { ok: false, error: `${which}${issue?.message ?? "Invalid file"}` };
  }
  let base: string | null;
  try {
    base = await ownFolderId(user.id, intoFolderId);
  } catch {
    return { ok: false, error: "That folder no longer exists" };
  }

  const folders: FlatFolder[] = await db.folder.findMany({ where: { userId: user.id }, select: { id: true, name: true, parentId: true } });
  async function folderFor(path: string[]) {
    let parent = base;
    for (const name of path) {
      const found = folders.find((f) => f.parentId === parent && f.name.toLowerCase() === name.toLowerCase());
      if (found) {
        parent = found.id;
        continue;
      }
      if (folders.length >= MAX_FOLDERS || depthOf(folders, parent) >= MAX_FOLDER_DEPTH) break;
      const created = await db.folder.create({ data: { userId: user.id, name, parentId: parent }, select: { id: true, name: true, parentId: true } });
      folders.push(created);
      parent = created.id;
    }
    return parent;
  }

  for (const n of parsed.data) {
    const { tags, folder, ...rest } = n;
    const category = (CATEGORIES as readonly string[]).includes(rest.category) ? rest.category : "";
    await db.note.create({
      data: {
        ...rest,
        category,
        excerpt: excerptOf(rest.content),
        userId: user.id,
        isDraft: !rest.title,
        folderId: await folderFor(folder),
        tags: { create: await tagConnections(tags) },
      },
    });
  }
  refreshLists();
  return { ok: true, data: { count: parsed.data.length } };
}

/* ------------------------------------------------------------------ folders */

const folderName = z.string().trim().min(1, "Give the folder a name").max(60, "Folder names can be up to 60 characters");

async function userFolders(userId: string): Promise<FlatFolder[]> {
  return db.folder.findMany({ where: { userId }, select: { id: true, name: true, parentId: true } });
}

function siblingTaken(folders: FlatFolder[], parentId: string | null, name: string, except?: string) {
  return folders.some((f) => f.parentId === parentId && f.id !== except && f.name.toLowerCase() === name.toLowerCase());
}

export async function createFolder(name: string, parentId: string | null): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const parsed = folderName.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const folders = await userFolders(user.id);
  if (folders.length >= MAX_FOLDERS) return { ok: false, error: `You can have up to ${MAX_FOLDERS} folders.` };
  if (parentId && !folders.some((f) => f.id === parentId)) return { ok: false, error: "That folder no longer exists" };
  if (depthOf(folders, parentId) >= MAX_FOLDER_DEPTH) return { ok: false, error: `Folders can be nested up to ${MAX_FOLDER_DEPTH} levels deep.` };
  if (siblingTaken(folders, parentId, parsed.data)) return { ok: false, error: "There's already a folder with that name here." };
  const f = await db.folder.create({ data: { userId: user.id, name: parsed.data, parentId } });
  revalidatePath("/notes");
  return { ok: true, data: { id: f.id } };
}

export async function renameFolder(id: string, name: string): Promise<ActionResult> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const parsed = folderName.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const folders = await userFolders(user.id);
  const f = folders.find((x) => x.id === id);
  if (!f) return { ok: false, error: "Folder not found" };
  if (siblingTaken(folders, f.parentId, parsed.data, id)) return { ok: false, error: "There's already a folder with that name here." };
  await db.folder.update({ where: { id }, data: { name: parsed.data } });
  revalidatePath("/notes");
  return { ok: true };
}

export async function moveFolder(id: string, parentId: string | null): Promise<ActionResult> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const folders = await userFolders(user.id);
  const f = folders.find((x) => x.id === id);
  if (!f) return { ok: false, error: "Folder not found" };
  if (parentId && !folders.some((x) => x.id === parentId)) return { ok: false, error: "That folder no longer exists" };
  if (parentId && isAncestor(folders, id, parentId)) return { ok: false, error: "A folder can't go inside itself." };
  if (depthOf(folders, parentId) + subtreeHeight(folders, id) > MAX_FOLDER_DEPTH) {
    return { ok: false, error: `Folders can be nested up to ${MAX_FOLDER_DEPTH} levels deep.` };
  }
  if (siblingTaken(folders, parentId, f.name, id)) return { ok: false, error: "There's already a folder with that name there." };
  await db.folder.update({ where: { id }, data: { parentId } });
  revalidatePath("/notes");
  return { ok: true };
}

/** Delete a folder. Its notes and subfolders move up to its parent; no note is deleted. */
export async function deleteFolder(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const limited = await rateLimited(user.id);
  if (limited) return limited;
  const folders = await userFolders(user.id);
  const f = folders.find((x) => x.id === id);
  if (!f) return { ok: false, error: "Folder not found" };
  const parent = f.parentId;
  // Subfolders whose names clash with the parent's keep a suffix rather than merging.
  const children = folders.filter((x) => x.parentId === id);
  await db.$transaction(async (tx) => {
    const siblings = folders.filter((x) => x.parentId === parent && x.id !== id);
    for (const c of children) {
      let name = c.name;
      for (let i = 2; siblings.some((s) => s.name.toLowerCase() === name.toLowerCase()); i++) name = `${c.name} (${i})`.slice(0, 60);
      siblings.push({ ...c, name });
      await tx.folder.update({ where: { id: c.id }, data: { parentId: parent, name } });
    }
    // updateMany sets updatedAt, so move notes one statement at a time with their own timestamps kept.
    const notes = await tx.note.findMany({ where: { folderId: id, userId: user.id }, select: { id: true, updatedAt: true } });
    for (const n of notes) await tx.note.update({ where: { id: n.id }, data: { folderId: parent, updatedAt: n.updatedAt } });
    await tx.folder.delete({ where: { id } });
  });
  refreshLists();
  return { ok: true };
}
