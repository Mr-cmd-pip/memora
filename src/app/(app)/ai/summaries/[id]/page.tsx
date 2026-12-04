import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseJsonArray, type KeyTerm } from "@/lib/ai-sources";
import { readableNote } from "@/lib/community";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Markdown } from "@/components/markdown";
import { DeleteAiItemButton } from "@/components/ai/delete-buttons";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Summary" };

export default async function SummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const s = await db.noteSummary.findFirst({ where: { id, userId: user.id } });
  if (!s) notFound();

  // Link back to the source only while the user can still open it.
  const note = s.noteId
    ? await db.note.findFirst({ where: readableNote(s.noteId, user.id), select: { id: true, userId: true } })
    : null;
  const sourceHref = note
    ? note.userId === user.id
      ? `/notes/${note.id}`
      : `/n/${note.id}`
    : s.documentId
      ? `/ai/documents/${s.documentId}`
      : null;
  const points = parseJsonArray<string>(s.keyPoints);
  const terms = parseJsonArray<KeyTerm>(s.keyTerms);

  return (
    <div className="mx-auto max-w-3xl animate-fade-up">
      <Link href="/ai" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> AI Studio
      </Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="mb-1 flex items-center gap-2 text-sm text-muted">
            <Badge tone="accent">AI summary</Badge> Saved {formatDate(s.createdAt)}, private to you
          </p>
          <h1 className="text-2xl font-semibold tracking-tight break-words">{s.sourceTitle}</h1>
          {sourceHref ? (
            <Link href={sourceHref} className="text-sm text-accent hover:underline">View original</Link>
          ) : (
            <p className="text-sm text-muted">The original is no longer available.</p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <ButtonLink href={`/ai/generate?source=summary:${s.id}`}>
            <Sparkles className="h-4 w-4" aria-hidden /> Create flashcards
          </ButtonLink>
          <DeleteAiItemButton kind="summary" id={s.id} />
        </div>
      </div>

      <Card className="p-5 sm:p-6">
        <Markdown>{s.summary}</Markdown>
      </Card>

      {points.length > 0 && (
        <Card className="mt-5 p-5 sm:p-6">
          <h2 className="mb-3 text-lg font-semibold">Key points</h2>
          <ul className="space-y-2">
            {points.map((p, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                <span className="text-ink-soft">{p}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {terms.length > 0 && (
        <Card className="mt-5 p-5 sm:p-6">
          <h2 className="mb-3 text-lg font-semibold">Key terms</h2>
          <dl className="divide-y divide-line">
            {terms.map((t, i) => (
              <div key={i} className="grid gap-1 py-2.5 sm:grid-cols-[12rem_1fr] sm:gap-4">
                <dt className="font-medium">{t.term}</dt>
                <dd className="text-ink-soft">{t.definition}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </div>
  );
}
