"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { pruneTags, tagConnections } from "@/lib/tags";
import { fieldErrors, noteSchema, type ActionResult, type NoteInput } from "@/lib/validation";
import { limit, retryMessage } from "@/lib/rate-limit";


/**
 * Autosave. Creates the note on the first save (id = null), then updates it.
 * `publish` turns a draft into a saved note.
 */
export async function saveNote(
  id: string | null,
  input: NoteInput,
  publish = false,
): Promise<ActionResult<{ id: string; updatedAt: string; isDraft: boolean }>> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    return { ok: false, error: Object.values(errors)[0] ?? "Invalid note", fieldErrors: errors };
  }
  const { tags, ...rest } = parsed.data;
  const fields = { ...rest, excerpt: rest.content.slice(0, 600) };
  if (publish && !fields.title) {
    return { ok: false, error: "Give your note a title before saving", fieldErrors: { title: "Title is required" } };
  }
  const connections = await tagConnections(tags);

  let note;
  if (id) {
    const existing = await db.note.findFirst({ where: { id, userId: user.id }, select: { id: true } });
    if (!existing) return { ok: false, error: "Note not found" };
    note = await db.$transaction(async (tx) => {
      await tx.noteTag.deleteMany({ where: { noteId: id } });
      return tx.note.update({
        where: { id },
        data: {
          ...fields,
          ...(publish ? { isDraft: false } : {}),
          tags: { create: connections },
        },
      });
    });
  } else {
    note = await db.note.create({
      data: {
        ...fields,
        userId: user.id,
        isDraft: !publish,
        tags: { create: connections },
      },
    });
  }

  // Autosaves don't revalidate: refreshing the current route mid-typing would re-render
  // the editor. Every page here is dynamic, so lists pick up changes on next visit anyway.
  if (publish) {
    revalidatePath("/notes");
    revalidatePath("/dashboard");
  }
  return {
    ok: true,
    data: { id: note.id, updatedAt: note.updatedAt.toISOString(), isDraft: note.isDraft },
  };
}

export async function deleteNote(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "You're doing that too often") };
  const { count } = await db.note.deleteMany({ where: { id, userId: user.id } });
  if (count === 0) return { ok: false, error: "Note not found" };
  await pruneTags();
  revalidatePath("/notes");
  revalidatePath("/dashboard");
  return { ok: true };
}
