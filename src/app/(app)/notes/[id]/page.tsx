import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Folder, Pencil } from "lucide-react";
import { countLabel, wordCount } from "@/lib/note-text";
import { requireUser } from "@/lib/auth";
import { getOwnNote } from "@/lib/notes";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Markdown } from "@/components/markdown";
import { VisibilityControl } from "@/components/community/visibility-control";
import { ContentActions } from "@/components/community/content-actions";
import type { Visibility } from "@/lib/validation";
import { Bookmark, Eye, Heart } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { NoteAiActions } from "@/components/ai/note-ai-actions";
import { TrackOpen } from "@/components/track-open";
import { isShared } from "@/lib/community";

export const metadata: Metadata = { title: "Note" };

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const note = await getOwnNote(user.id, id);
  if (!note) notFound();

  return (
    <article className="animate-fade-up mx-auto max-w-3xl">
      <TrackOpen kind="note" id={note.id} />
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <Link href="/notes" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden /> All notes
        </Link>
        <div className="flex flex-wrap gap-2">
          <ContentActions kind="note" id={note.id} title={note.title} sharePath={isShared(note) ? `/n/${note.id}` : undefined} />
          <ButtonLink href={`/notes/${note.id}/edit`}>
            <Pencil className="h-4 w-4" aria-hidden /> Edit
          </ButtonLink>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
        {note.isDraft ? (
          <p className="text-sm text-muted">This is a draft. Save it from the editor before publishing.</p>
        ) : (
          <VisibilityControl kind="note" id={note.id} initial={note.visibility as Visibility} removed={!!note.removedAt} />
        )}
        <div className="flex items-center gap-3 text-sm text-muted tabular-nums">
          <span className="inline-flex items-center gap-1" aria-label={`${note._count.likes} likes`}><Heart className="h-3.5 w-3.5" aria-hidden />{note._count.likes}</span>
          <span className="inline-flex items-center gap-1" aria-label={`${note._count.saves} saves`}><Bookmark className="h-3.5 w-3.5" aria-hidden />{note._count.saves}</span>
          <span className="inline-flex items-center gap-1" aria-label={`${note._count.views} views`}><Eye className="h-3.5 w-3.5" aria-hidden />{note._count.views}</span>
        </div>
      </div>

      <header className="border-b border-line pb-6">
        <div className="flex flex-wrap items-center gap-2">
          {note.category && <Badge>{note.category}</Badge>}
          {note.subject && (
            <Link href={`/notes?subject=${encodeURIComponent(note.subject)}`}>
              <Badge tone="accent">{note.subject}</Badge>
            </Link>
          )}
          {note.isDraft && <Badge tone="warning">Draft</Badge>}
        </div>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {note.title || <span className="text-muted italic">Untitled note</span>}
        </h1>
        {note.description && <p className="mt-3 text-lg text-muted text-pretty">{note.description}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          {note.publishedAt && <span>Published {formatDate(note.publishedAt)}</span>}
          <span>Updated {formatDate(note.updatedAt)}</span>
          <span>{countLabel(wordCount(note.content))}</span>
          {note.folder && (
            <Link href={`/notes?folder=${note.folder.id}`} className="inline-flex items-center gap-1 hover:text-accent">
              <Folder className="h-3.5 w-3.5" aria-hidden /> {note.folder.name}
            </Link>
          )}
          {note.tags.map(({ tag }) => (
            <Link key={tag.id} href={`/notes?tag=${encodeURIComponent(tag.name)}`} className="hover:text-accent">
              #{tag.name}
            </Link>
          ))}
        </div>
        {note.content.trim() && <NoteAiActions noteId={note.id} userId={user.id} />}
      </header>

      <div className="py-8 text-read">
        {note.content.trim() ? (
          <Markdown>{note.content}</Markdown>
        ) : (
          <p className="text-muted">
            This note is empty. <Link href={`/notes/${note.id}/edit`} className="text-accent hover:underline">Start writing</Link>.
          </p>
        )}
      </div>
    </article>
  );
}
