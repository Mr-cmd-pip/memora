import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Layers } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getOwnDeck } from "@/lib/decks";
import { parseMode } from "@/lib/srs";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { DeckStudy } from "@/components/study/deck-study";
import { TrackOpen } from "@/components/track-open";

export const metadata: Metadata = { title: "Study" };

export default async function StudyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const [{ id }, { mode }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const deck = await getOwnDeck(user.id, id);
  if (!deck) notFound();

  if (deck.cards.length === 0) {
    return (
      <EmptyState
        icon={<Layers className="h-5 w-5" />}
        title="Nothing to study yet"
        description="This deck doesn't have any cards. Add some, then come back."
        action={<ButtonLink href={`/decks/${deck.id}/edit`}>Add cards</ButtonLink>}
      />
    );
  }

  return (
    <>
      <TrackOpen kind="deck" id={deck.id} />
      <DeckStudy
        userId={user.id}
        deck={deck}
        mode={parseMode(mode)}
        base={`/decks/${deck.id}/study`}
        backHref={`/decks/${deck.id}`}
      />
    </>
  );
}
