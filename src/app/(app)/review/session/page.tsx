import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { reviewQueue, scheduleStates } from "@/lib/review";
import { StudySession } from "@/components/study/study-session";

export const metadata: Metadata = { title: "Review session" };

/** A spaced-review session across all decks: due cards (hardest first), then new cards. */
export default async function ReviewSessionPage() {
  const user = await requireUser("/review/session");
  const q = await reviewQueue(user.id);
  const cards = [...q.due, ...q.fresh];
  if (!cards.length) redirect("/review");
  const states = await scheduleStates(user.id, cards.map((c) => c.id));

  return (
    <StudySession
      // Fixed key: once started, the session keeps its cards even when the due list changes.
      key="review"
      deck={{ id: null, title: "Spaced review" }}
      backHref="/review"
      mode="review"
      states={states}
      cards={cards.map((c) => ({ id: c.id, question: c.question, answer: c.answer, deckTitle: c.deckTitle }))}
    />
  );
}
