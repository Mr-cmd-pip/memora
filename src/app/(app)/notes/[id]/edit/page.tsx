import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getFolders, getNoteSubjects, getOwnNote } from "@/lib/notes";
import { NoteEditor } from "@/components/notes/note-editor";
import { TrackOpen } from "@/components/track-open";

export const metadata: Metadata = { title: "Edit note" };

export default async function EditNotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ selection?: string }>;
}) {
  const [{ id }, { selection }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const [note, subjects, folders] = await Promise.all([getOwnNote(user.id, id), getNoteSubjects(user.id), getFolders(user.id)]);
  if (!note) notFound();

  return (
    <>
      <TrackOpen kind="note" id={note.id} />
      <NoteEditor
        key={note.id}
        userId={user.id}
        folders={folders}
        notice={selection === "stale" ? "stale-selection" : undefined}
        note={{
          id: note.id,
          title: note.title,
          description: note.description,
          subject: note.subject,
          category: note.category,
          content: note.content,
          tags: note.tags.map((t) => t.tag.name),
          folderId: note.folderId,
          isDraft: note.isDraft,
          updatedAt: note.updatedAt.toISOString(),
        }}
        subjects={subjects.map((s) => s.subject).filter(Boolean)}
      />
    </>
  );
}
