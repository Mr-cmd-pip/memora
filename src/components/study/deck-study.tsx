import { Brain, Flame, ListChecks } from "lucide-react";
import { db } from "@/lib/db";
import { difficultCards, reviewQueue, scheduleStates } from "@/lib/review";
import { MODE_LABELS, dueLabel, isQuizMode, type StudyMode } from "@/lib/srs";
import { buildExam, buildMatchRounds, buildQuiz, quizAvailability, shuffle } from "@/lib/quiz";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { StudySession } from "./study-session";
import { StudyModeTabs } from "./mode-tabs";
import { QuizSession } from "./quiz-session";
import { MatchGame } from "./match-game";
import { PracticeExam } from "./practice-exam";

type Card = { id: string; question: string; answer: string; updatedAt: Date };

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
  // Remount a session only when the deck's cards or the mode change, never because results were
  // saved: saving re-renders this page, and a quiz built afresh must not replace the one in progress.
  const signature = deck.cards.map((c) => `${c.id}:${c.updatedAt.getTime()}`).join(",");
  const plain = deck.cards.map((c) => ({ id: c.id, question: c.question, answer: c.answer }));
  const studyHref = `${base}?mode=difficult`;

  if (isQuizMode(mode)) {
    const can = quizAvailability(mode, plain);
    if (!can.ok) {
      return (
        <Empty base={base} mode={mode}>
          <EmptyState
            icon={<ListChecks className="h-5 w-5" />}
            title={`${MODE_LABELS[mode]} isn't available for this deck`}
            description={`${can.reason}. Add more cards, or study them as flashcards.`}
            action={<ButtonLink href={base}>Study as flashcards</ButtonLink>}
          />
        </Empty>
      );
    }
    const key = `${mode}:${signature}`;
    const common = { deck: { id: deck.id, title: deck.title }, cards: plain, backHref, studyHref };
    if (mode === "match") {
      const rounds = buildMatchRounds(plain);
      return <MatchGame key={key} {...common} rounds={rounds} answerOrders={rounds.map((r) => shuffle(r.pairs.map((p) => p.id)))} />;
    }
    if (mode === "exam") return <PracticeExam key={key} {...common} questions={buildExam(plain)} />;
    return <QuizSession key={key} {...common} mode={mode} questions={buildQuiz(mode, plain)} />;
  }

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
            description="Cards you mark as “Need practice”, miss in reviews or get wrong in a quiz collect here."
            action={<ButtonLink href={base}>Study the deck</ButtonLink>}
          />
        </Empty>
      );
    }
  } else {
    cards = mode === "random" ? shuffle(plain) : plain;
  }

  const states = await scheduleStates(userId, cards.map((c) => c.id));
  return (
    <StudySession
      key={mode === "review" || mode === "difficult" ? mode : `${mode}:${signature}`}
      deck={{ id: deck.id, title: deck.title }}
      backHref={backHref}
      mode={mode}
      states={states}
      cards={cards.map((c) => ({ id: c.id, question: c.question, answer: c.answer }))}
    />
  );
}

function Empty({ base, mode, children }: { base: string; mode: StudyMode; children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">{MODE_LABELS[mode]}</h1>
      <StudyModeTabs base={base} mode={mode} />
      {children}
    </div>
  );
}
