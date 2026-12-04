import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getFolders, getNoteSubjects } from "@/lib/notes";
import { NoteEditor } from "@/components/notes/note-editor";

export const metadata: Metadata = { title: "New note" };

export default async function NewNotePage({ searchParams }: { searchParams: Promise<{ folder?: string }> }) {
  const { folder } = await searchParams;
  const user = await requireUser();
  const [subjects, folders] = await Promise.all([getNoteSubjects(user.id), getFolders(user.id)]);
  return (
    <NoteEditor
      userId={user.id}
      folders={folders}
      initialFolderId={folders.some((f) => f.id === folder) ? folder : null}
      subjects={subjects.map((s) => s.subject).filter(Boolean)}
    />
  );
}
