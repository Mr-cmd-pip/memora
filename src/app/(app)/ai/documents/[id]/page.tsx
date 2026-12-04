import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseJsonArray } from "@/lib/ai-sources";
import { MAX_SOURCE_CHARS } from "@/lib/ai";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, MetaList } from "@/components/ui/card";
import { DeleteAiItemButton } from "@/components/ai/delete-buttons";
import { formatDate, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Document" };

const PER_VIEW = 10;

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ p?: string }>;
}) {
  const [{ id }, { p }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const doc = await db.document.findFirst({ where: { id, userId: user.id } });
  if (!doc) notFound();

  const pages = parseJsonArray<string>(doc.pages);
  const isPdf = doc.mimeType === "application/pdf";
  const unit = isPdf ? "page" : "section";
  const views = Math.max(1, Math.ceil(pages.length / PER_VIEW));
  const view = Math.min(views, Math.max(1, Number(p) || 1));
  const start = (view - 1) * PER_VIEW;
  const shown = pages.slice(start, start + PER_VIEW);
  const summaries = await db.noteSummary.findMany({
    where: { userId: user.id, documentId: doc.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  });

  return (
    <div className="animate-fade-up">
      <Link href="/ai" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> AI Studio
      </Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{doc.filename}</h1>
          <MetaList
            className="mt-1.5"
            items={[
              <Badge key="type">{isPdf ? "PDF" : "TXT"}</Badge>,
              pluralize(doc.pageCount, unit),
              `${doc.charCount.toLocaleString("en-US")} characters`,
              `${(doc.sizeBytes / 1024).toFixed(0)} KB`,
              `Uploaded ${formatDate(doc.createdAt)}`,
            ]}
          />
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <ButtonLink href={`/ai/generate?source=document:${doc.id}`}>
            <Sparkles className="h-4 w-4" aria-hidden /> Generate flashcards
          </ButtonLink>
          <ButtonLink href={`/ai/summarize?source=document:${doc.id}`} variant="secondary">
            Summarize
          </ButtonLink>
          <DeleteAiItemButton kind="document" id={doc.id} />
        </div>
      </div>

      {doc.charCount > MAX_SOURCE_CHARS && (
        <p className="mb-4 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-soft">
          This document is longer than one AI request can handle ({MAX_SOURCE_CHARS.toLocaleString("en-US")} characters).
          You&apos;ll choose which {unit}s to use when generating or summarizing.
        </p>
      )}
      {summaries.length > 0 && (
        <p className="mb-4 text-sm text-muted">
          Saved summaries:{" "}
          {summaries.map((s, i) => (
            <span key={s.id}>
              {i > 0 && ", "}
              <Link href={`/ai/summaries/${s.id}`} className="text-accent hover:underline">
                {formatDate(s.createdAt)}
              </Link>
            </span>
          ))}
        </p>
      )}

      <h2 className="mb-3 text-lg font-semibold">Extracted text</h2>
      <ol className="space-y-3">
        {shown.map((text, i) => (
          <li key={start + i}>
            <Card className="p-4 sm:p-5">
              <p className="mb-2 text-sm font-semibold text-ink">
                {unit} {start + i + 1}
              </p>
              {text.trim() ? (
                <p className="max-h-96 overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap text-ink-soft">{text}</p>
              ) : (
                <p className="text-sm text-muted italic">No text on this {unit}.</p>
              )}
            </Card>
          </li>
        ))}
      </ol>

      {views > 1 && (
        <nav className="mt-6 flex items-center justify-between" aria-label="Pages">
          {view > 1 ? (
            <ButtonLink href={`?p=${view - 1}`} variant="secondary" size="sm">
              <ChevronLeft className="h-4 w-4" aria-hidden /> Previous
            </ButtonLink>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted">
            {unit}s {start + 1}–{Math.min(pages.length, start + PER_VIEW)} of {pages.length}
          </span>
          {view < views ? (
            <ButtonLink href={`?p=${view + 1}`} variant="secondary" size="sm">
              Next <ChevronRight className="h-4 w-4" aria-hidden />
            </ButtonLink>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
