import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MAX_SOURCE_CHARS, remainingThisHour } from "@/lib/ai";
import { loadSource, parseSourceRef, toSourceInfo } from "@/lib/ai-sources";
import { CardGenerator } from "@/components/ai/card-generator";

export const metadata: Metadata = { title: "Generate flashcards" };

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ source?: string }> }) {
  const { source } = await searchParams;
  const user = await requireUser(`/ai/generate?source=${encodeURIComponent(source ?? "")}`);
  const ref = parseSourceRef(source);
  // No source chosen yet: the AI Studio hub lists notes, files and summaries to pick from.
  if (!source) redirect("/ai");
  const src = ref ? await loadSource(user.id, ref) : null;
  if (!src) notFound();

  const [decks, remaining] = await Promise.all([
    db.deck.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, visibility: true, _count: { select: { cards: true } } },
      take: 200,
    }),
    remainingThisHour(user.id),
  ]);

  return (
    <CardGenerator
      source={toSourceInfo(src)}
      decks={decks.map((d) => ({ id: d.id, title: d.title, visibility: d.visibility, cardCount: d._count.cards }))}
      maxChars={MAX_SOURCE_CHARS}
      remaining={remaining}
    />
  );
}
