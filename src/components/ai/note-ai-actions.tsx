import Link from "next/link";
import { FileText, Sparkles } from "lucide-react";
import { db } from "@/lib/db";
import { ButtonLink } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";

/** AI tools for a note the viewer can read. Summaries are the viewer's own and private. */
export async function NoteAiActions({ noteId, userId, foreign }: { noteId: string; userId: string; foreign?: boolean }) {
  const summaries = await db.noteSummary.findMany({
    where: { userId, noteId },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, createdAt: true },
  });
  return (
    <section
      aria-label="AI study tools"
      className="mt-6 flex flex-col gap-3 rounded-xl border border-accent/20 bg-accent-soft/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="text-sm">
        <p className="flex items-center gap-1.5 font-medium text-ink">
          <Sparkles className="h-4 w-4 text-accent" aria-hidden /> Study this note with AI
        </p>
        <p className="text-xs text-muted">
          {foreign ? "Results are saved privately to your account. The note isn't changed." : "Your note stays exactly as it is."}
          {summaries.length > 0 && (
            <>
              {" "}Your summaries:{" "}
              {summaries.map((s, i) => (
                <span key={s.id}>
                  {i > 0 && ", "}
                  <Link href={`/ai/summaries/${s.id}`} className="text-accent hover:underline">
                    {formatDate(s.createdAt)}
                  </Link>
                </span>
              ))}
            </>
          )}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <ButtonLink href={`/ai/generate?source=note:${noteId}`} size="sm">
          <Sparkles className="h-3.5 w-3.5" aria-hidden /> Generate flashcards
        </ButtonLink>
        <ButtonLink href={`/ai/summarize?source=note:${noteId}`} size="sm" variant="secondary">
          <FileText className="h-3.5 w-3.5" aria-hidden /> Summarize
        </ButtonLink>
      </div>
    </section>
  );
}
