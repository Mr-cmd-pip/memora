import type { Metadata } from "next";
import { QUIZ_MODES, type QuizMode } from "@/lib/srs";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { remainingThisHour } from "@/lib/ai";
import { MAX_RUN_CHARS } from "@/lib/ai/budget";
import { loadSource, parseSelection, parseSourceRef, selectionText, toSourceInfo } from "@/lib/ai-sources";
import { CardGenerator } from "@/components/ai/card-generator";

export const metadata: Metadata = { title: "Generate flashcards" };

export default async function GeneratePage({ searchParams }: { searchParams: Promise<{ source?: string; from?: string; to?: string; h?: string; then?: string }> }) {
  const { source, from, to, h, then } = await searchParams;
  const back = new URLSearchParams({ source: source ?? "", ...(from && to && h ? { from, to, h } : {}) });
  const user = await requireUser(`/ai/generate?${back}`);
  const ref = parseSourceRef(source);
  // No source chosen yet: the AI Studio hub lists notes, files and summaries to pick from.
  if (!source) redirect("/ai");
  const src = ref ? await loadSource(user.id, ref) : null;
  if (!src) notFound();
  // From text selected in a note: offsets into its content, checked against a fingerprint.
  const sel = src.kind === "note" ? parseSelection(from, to, h) : null;
  const selected = sel ? selectionText(src, sel) : null;
  if (sel && !selected) redirect(src.href.startsWith("/notes/") ? `${src.href}/edit?selection=stale` : src.href);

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
      maxChars={MAX_RUN_CHARS}
      remaining={remaining}
      thenStudy={(QUIZ_MODES as readonly string[]).includes(then ?? "") ? (then as QuizMode) : null}
      selection={sel && selected ? { ...sel, chars: selected.trim().length, preview: selected.slice(0, 600) } : null}
    />
  );
}
