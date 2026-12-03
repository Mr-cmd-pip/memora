import { Brain, Flame } from "lucide-react";
import { db } from "@/lib/db";
import { difficultCards, reviewQueue } from "@/lib/review";
import { MODE_LABELS, type StudyMode } from "@/lib/srs";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { StudySession } from "./study-session";
import { StudyModeTabs } from "./mode-tabs";
import { dueLabel } from "@/lib/srs";

type Card = { id: string; question: string; answer: string; updatedAt: Date };

function shuffled<T>(items: T[]) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Study a deck (already access-checked) in the chosen mode. */
export async function DeckStudy({
  userId,
  deck,
  mode,
  base,
  backHref,
}: {
  userId: string;
  deck: { id: string; title: string; cards: Card[] };
  mode: StudyMode;
  base: string;
  backHref: string;
}) {
  const signature = deck.cards.map((c) => `${c.id}:${c.updatedAt.getTime()}`).join(",");
  let cards: { id: string; question: string; answer: string }[];

  if (mode === "review") {
    const q = await reviewQueue(userId, deck.id);
    cards = [...q.due, ...q.fresh];
    if (!cards.length) {
      const next = await db.cardSchedule.findFirst({
        where: { userId, card: { deckId: deck.id } },
        orderBy: { dueAt: "asc" },
        select: { dueAt: true },
      });
      return (
        <Empty base={base} mode={mode}>
          <EmptyState
            icon={<Brain className="h-5 w-5" />}
            title="Nothing due in this deck"
            description={
              next ? `You're all caught up. The next card is due ${dueLabel(next.dueAt)}.` : "You're all caught up."
            }
            action={<ButtonLink href={`${base}?mode=random`} variant="secondary">Study all cards anyway</ButtonLink>}
          />
        </Empty>
      );
    }
  } else if (mode === "difficult") {
    cards = (await difficultCards(userId, deck.id)) ?? [];
    if (!cards.length) {
      return (
        <Empty base={base} mode={mode}>
          <EmptyState
            icon={<Flame className="h-5 w-5" />}
            title="No difficult cards yet"
            description="Cards you mark as “Need practice” or miss in reviews will collect here."
            action={<ButtonLink href={base}>Study the deck</ButtonLink>}
          />
        </Empty>
      );
    }
  } else {
    cards = mode === "random" ? shuffled(deck.cards) : deck.cards;
  }

  return (
    <StudySession
      // Remount only when the deck's cards or the mode change, never because results were saved.
      key={mode === "review" || mode === "difficult" ? mode : `${mode}:${signature}`}
      deck={{ id: deck.id, title: deck.title }}
      backHref={backHref}
      mode={mode}
      cards={cards.map((c) => ({ id: c.id, question: c.question, answer: c.answer }))}
    />
  );
}

function Empty({ base, mode, children }: { base: string; mode: StudyMode; children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">{MODE_LABELS[mode]} mode</h1>
      <StudyModeTabs base={base} mode={mode} />
      {children}
    </div>
  );
}
