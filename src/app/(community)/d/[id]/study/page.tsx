import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { readableDeck } from "@/lib/community";
import { parseMode } from "@/lib/srs";
import { DeckStudy } from "@/components/study/deck-study";
import { TrackOpen } from "@/components/track-open";

export const metadata: Metadata = { title: "Study" };

/** Study any public deck (or your own). Results and review schedules are saved to your account only. */
export default async function PublicStudyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const [{ id }, { mode }] = await Promise.all([params, searchParams]);
  const user = await requireUser(`/d/${id}/study`);
  const deck = await db.deck.findFirst({
    where: readableDeck(id, user.id),
    include: { cards: { orderBy: { position: "asc" } } },
  });
  if (!deck || deck.cards.length === 0) notFound();

  return (
    <>
      <TrackOpen kind="deck" id={deck.id} />
      <DeckStudy userId={user.id} deck={deck} mode={parseMode(mode)} base={`/d/${deck.id}/study`} backHref={`/d/${deck.id}`} />
    </>
  );
}
