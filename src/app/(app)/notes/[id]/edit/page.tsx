import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getNoteSubjects, getOwnNote } from "@/lib/notes";
import { NoteEditor } from "@/components/notes/note-editor";
import { TrackOpen } from "@/components/track-open";

export const metadata: Metadata = { title: "Edit note" };

export default async function EditNotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const [note, subjects] = await Promise.all([getOwnNote(user.id, id), getNoteSubjects(user.id)]);
  if (!note) notFound();

  return (
    <>
      <TrackOpen kind="note" id={note.id} />
      <NoteEditor
        key={note.id}
        note={{
          id: note.id,
          title: note.title,
          description: note.description,
          subject: note.subject,
          category: note.category,
          content: note.content,
          tags: note.tags.map((t) => t.tag.name),
          isDraft: note.isDraft,
          updatedAt: note.updatedAt.toISOString(),
        }}
        subjects={subjects.map((s) => s.subject).filter(Boolean)}
      />
    </>
  );
}
