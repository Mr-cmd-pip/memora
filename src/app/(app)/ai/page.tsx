import type { Metadata } from "next";
import Link from "next/link";
import { ScanLine, BookOpenText, ClipboardPaste, FileArchive, FileImage, FileText, Presentation, NotebookPen, ShieldCheck, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { usageAllowance } from "@/lib/ai";
import { Card, EmptyState, MetaList, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { AddMaterial } from "@/components/ai/add-material";
import { FORMAT_LABELS, formatOf, unitOf, type DocFormat } from "@/lib/document-formats";
import { DeleteAiItemButton } from "@/components/ai/delete-buttons";
import { pluralize, timeAgo } from "@/lib/utils";
import { ownNote } from "@/lib/community";

export const metadata: Metadata = { title: "AI Studio" };

const FORMAT_ICONS: Record<DocFormat, typeof FileText> = {
  pdf: FileText,
  txt: FileText,
  md: FileText,
  docx: FileText,
  doc: FileText,
  pptx: Presentation,
  image: FileImage,
  scan: ScanLine,
  zip: FileArchive,
  text: ClipboardPaste,
};

export default async function AiStudioPage() {
  const user = await requireUser();
  const [documents, summaries, notes, remaining] = await Promise.all([
    db.document.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, filename: true, mimeType: true, format: true, ocr: true, pageCount: true, charCount: true, createdAt: true },
    }),
    db.noteSummary.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, sourceTitle: true, summary: true, createdAt: true, noteId: true, documentId: true },
    }),
    db.note.findMany({
      where: { ...ownNote(user.id), content: { not: "" } },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: { id: true, title: true, subject: true, updatedAt: true },
    }),
    usageAllowance(user.id),
  ]);

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="AI Studio"
        description="Turn notes, files and pasted text into flashcards and summaries. You review and approve everything before it's saved."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-8">
          <section aria-labelledby="upload-heading">
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="upload-heading" className="text-lg font-semibold">Add material</h2>
                <ButtonLink href="/scan" variant="secondary" size="sm">
                  <ScanLine className="h-4 w-4" aria-hidden /> Scan paper notes
                </ButtonLink>
              </div>
              <p className="mt-1 mb-4 text-sm text-muted">Upload a file or paste text, then turn it into flashcards or a summary.</p>
              <AddMaterial />
            </Card>
          </section>

          <section aria-labelledby="notes-heading">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="notes-heading" className="text-lg font-semibold">From your notes</h2>
              <Link href="/notes" className="touch text-sm text-accent hover:underline">All notes</Link>
            </div>
            {notes.length === 0 ? (
              <EmptyState
                icon={<NotebookPen className="h-5 w-5" />}
                title="No notes yet"
                description="Write a note, then generate flashcards or a summary from it. You can also use public notes from Explore."
                action={<ButtonLink href="/notes/new">New note</ButtonLink>}
              />
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface shadow-xs">
                {notes.map((n) => (
                  <li key={n.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <Link href={`/notes/${n.id}`} className="touch-pad block truncate font-medium hover:text-accent">
                        {n.title || "Untitled note"}
                      </Link>
                      <p className="text-xs text-muted">
                        {n.subject || "No subject"}, edited {timeAgo(n.updatedAt)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <ButtonLink href={`/ai/generate?source=note:${n.id}`} size="sm" variant="secondary">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden /> Flashcards
                      </ButtonLink>
                      <ButtonLink href={`/ai/summarize?source=note:${n.id}`} size="sm" variant="secondary">
                        Summarize
                      </ButtonLink>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {documents.length > 0 && (
            <section aria-labelledby="files-heading">
              <h2 id="files-heading" className="mb-3 text-base font-semibold">Your files</h2>
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface shadow-xs" aria-label="Your documents">
                {documents.map((d) => {
                  const format = formatOf(d);
                  const Icon = FORMAT_ICONS[format];
                  return (
                  <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                    <Icon className="h-5 w-5 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <Link href={`/ai/documents/${d.id}`} className="block truncate font-medium hover:text-accent">
                        {d.filename}
                      </Link>
                      <MetaList
                        size="xs"
                        items={[
                          FORMAT_LABELS[format] + (d.ocr ? " (text read from images)" : ""),
                          format === "pdf" || format === "pptx" ? pluralize(d.pageCount, unitOf(format)) : null,
                          `${d.charCount.toLocaleString("en-US")} characters`,
                          timeAgo(d.createdAt),
                        ].filter((x): x is string => !!x)}
                      />
                    </div>
                    <ButtonLink href={`/ai/generate?source=document:${d.id}`} size="sm" variant="secondary" className="max-sm:hidden">
                      Flashcards
                    </ButtonLink>
                    <DeleteAiItemButton kind="document" id={d.id} compact />
                  </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section aria-labelledby="summaries-heading">
            <h2 id="summaries-heading" className="mb-3 text-base font-semibold">Saved summaries</h2>
            {summaries.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">
                Summaries you save appear here. You can create flashcards from any of them.
              </p>
            ) : (
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {summaries.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-4 py-3">
                    <BookOpenText className="h-5 w-5 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <Link href={`/ai/summaries/${s.id}`} className="block truncate font-medium hover:text-accent">
                        {s.sourceTitle}
                      </Link>
                      <p className="truncate text-xs text-muted">
                        <span className="mr-2 text-ink-soft">{timeAgo(s.createdAt)}</span>
                        {s.summary.replace(/[#*_`>]/g, "").slice(0, 120)}
                      </p>
                    </div>
                    <ButtonLink href={`/ai/generate?source=summary:${s.id}`} size="sm" variant="secondary" className="max-sm:hidden">
                      Flashcards
                    </ButtonLink>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside aria-label="Usage and limits">
          <Card className="space-y-4 p-5 text-sm lg:sticky lg:top-6">
            <div>
              <p id="ai-usage-label" className="font-medium text-ink">
                {remaining.remaining} of {remaining.perHour} AI requests left this hour
              </p>
              <progress
                className="meter mt-2"
                max={remaining.perHour}
                value={remaining.remaining}
                aria-labelledby="ai-usage-label"
                aria-valuetext={`${remaining.remaining} of ${remaining.perHour} requests left this hour`}
              />
              <p className="mt-1.5 text-xs text-muted">The daily limit is {remaining.perDay}.</p>
            </div>
            <div className="border-t border-line pt-4">
              <h2 className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="h-4 w-4 text-accent" aria-hidden /> How AI works here
              </h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-4 text-ink-soft">
                <li>Generated cards and summaries are previews until you approve and save them.</li>
                <li>Nothing AI-generated is ever published automatically. New decks start private.</li>
                <li>Your original notes and files are never changed.</li>
                <li>The AI is told to use only your material, but it can still make mistakes. Check answers before you study them.</li>
                <li>Uploaded files are private. Text is extracted on our server, including text in images, and only the text is kept and sent to the AI.</li>
                <li>Long material is split into parts and sent in several requests. You see the cost first, and repeated runs reuse earlier results.</li>
              </ul>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
