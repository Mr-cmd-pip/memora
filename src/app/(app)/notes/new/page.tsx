import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getNoteSubjects } from "@/lib/notes";
import { NoteEditor } from "@/components/notes/note-editor";

export const metadata: Metadata = { title: "New note" };

export default async function NewNotePage() {
  const user = await requireUser();
  const subjects = await getNoteSubjects(user.id);
  return <NoteEditor subjects={subjects.map((s) => s.subject).filter(Boolean)} />;
}
