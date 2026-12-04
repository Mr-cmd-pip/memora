import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getAllSubjects, getOwnDeck } from "@/lib/decks";
import { DeckEditor } from "@/components/decks/deck-editor";
import { TrackOpen } from "@/components/track-open";

export const metadata: Metadata = { title: "Edit deck" };

export default async function EditDeckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const [deck, subjects] = await Promise.all([getOwnDeck(user.id, id), getAllSubjects(user.id)]);
  if (!deck) notFound();
  return (
    <>
      <TrackOpen kind="deck" id={deck.id} />
      <DeckEditor
        key={deck.updatedAt.toISOString()}
        deckId={deck.id}
        subjects={subjects}
        initial={{
          title: deck.title,
          description: deck.description,
          subject: deck.subject,
          category: deck.category,
          tags: deck.tags.map((t) => t.tag.name),
          cards: deck.cards.map((c) => ({ id: c.id, question: c.question, answer: c.answer })),
        }}
      />
    </>
  );
}
