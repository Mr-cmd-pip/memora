import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getAllSubjects } from "@/lib/decks";
import { DeckEditor } from "@/components/decks/deck-editor";

export const metadata: Metadata = { title: "New deck" };

export default async function NewDeckPage() {
  const user = await requireUser();
  return <DeckEditor subjects={await getAllSubjects(user.id)} />;
}
