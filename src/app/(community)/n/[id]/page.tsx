import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { authorSelect, isListed, isShared, readableNote, recordView, viewerState } from "@/lib/community";
import { isAdmin } from "@/lib/admin";
import { OwnerBanner } from "@/components/community/owner-banner";
import { RatingControl } from "@/components/community/rating";
import { ModerationActions } from "@/components/admin/moderation-actions";
import { Markdown } from "@/components/markdown";
import { Badge, MetaList } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { NoteAiActions } from "@/components/ai/note-ai-actions";
import { AuthorLink } from "@/components/community/author-link";
import { LikeButton, SaveButton, ViewCount } from "@/components/community/engagement";
import { ShareButton } from "@/components/community/share-button";
import { ReportButton } from "@/components/community/report-button";
import { formatDate } from "@/lib/utils";
import { TrackOpen } from "@/components/track-open";

async function load(id: string, viewerId?: string) {
  return db.note.findFirst({
    where: readableNote(id, viewerId),
    include: {
      user: authorSelect,
      tags: { include: { tag: true }, orderBy: { tag: { name: "asc" } } },
      _count: { select: { likes: true, saves: true, views: true, reports: { where: { status: "OPEN" } } } },
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const note = await load(id, user?.id);
  if (!note) return { title: "Not found" };
  // Unlisted, private and removed notes are never indexed by search engines.
  return {
    title: note.title || "Untitled note",
    description: note.description || undefined,
    ...(isListed(note) ? {} : { robots: { index: false, follow: false } }),
  };
}

export default async function PublicNotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const note = await load(id, user?.id);
  if (!note) notFound();

  const isOwner = note.userId === user?.id;
  const isPublic = isShared(note);
  const admin = isAdmin(user);
  await recordView("note", note.id, note.userId, user?.id);
  const state = await viewerState("note", note.id, user?.id);

  return (
    <article className="animate-fade-up mx-auto max-w-3xl">
      {user && <TrackOpen kind="note" id={note.id} />}
      {isOwner && <OwnerBanner kind="note" id={note.id} visibility={note.isDraft ? "PRIVATE" : note.visibility} removed={!!note.removedAt} />}
      {admin && !isOwner && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-sunken px-4 py-2.5 text-sm">
          <span className="font-medium text-ink-soft">Moderation</span>
          <ModerationActions kind="note" id={note.id} removed={!!note.removedAt} featured={!!note.featuredAt} listed={isListed(note)} openReports={note._count.reports} />
        </div>
      )}

      <header className="border-b border-line pb-6">
        <div className="flex flex-wrap items-center gap-2">
          {note.category && (
            <Link href={`/explore?category=${encodeURIComponent(note.category)}`}><Badge>{note.category}</Badge></Link>
          )}
          {note.subject && (
            <Link href={`/explore?subject=${encodeURIComponent(note.subject)}`}><Badge tone="accent">{note.subject}</Badge></Link>
          )}
        </div>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{note.title || "Untitled note"}</h1>
        {note.description && <p className="mt-3 text-lg text-muted text-pretty">{note.description}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <AuthorLink author={note.user} size="md" />
          <MetaList
            items={[
              note.publishedAt ? `Published ${formatDate(note.publishedAt)}` : `Created ${formatDate(note.createdAt)}`,
              `Updated ${formatDate(note.updatedAt)}`,
            ]}
          />
        </div>

        <div className="mt-4">
          <RatingControl
            kind="note"
            id={note.id}
            initialCount={note.ratingCount}
            initialAverage={note.ratingCount ? note.ratingSum / note.ratingCount : 0}
            initialRating={state.rating}
            signedIn={!!user}
            canRate={isPublic && !isOwner}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <LikeButton kind="note" id={note.id} initialLiked={state.liked} initialCount={note._count.likes} signedIn={!!user} disabled={!isPublic} />
          <SaveButton kind="note" id={note.id} initialSaved={state.saved} initialCount={note._count.saves} signedIn={!!user} disabled={!isPublic} />
          <ViewCount count={note._count.views} />
          <div className="ml-auto flex gap-2">
            {isPublic && <ShareButton path={`/n/${note.id}`} title={note.title} />}
            {isOwner && (
              <ButtonLink href={`/notes/${note.id}/edit`} variant="secondary">
                <Pencil className="h-4 w-4" aria-hidden /> Edit
              </ButtonLink>
            )}
          </div>
        </div>
        {user && note.content.trim() && <NoteAiActions noteId={note.id} userId={user.id} foreign={!isOwner} />}
      </header>

      <div className="py-8 text-read">
        {note.content.trim() ? <Markdown>{note.content}</Markdown> : <p className="text-muted">This note has no content.</p>}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-sm">
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted">
          {note.tags.map(({ tag }) => (
            <Link key={tag.id} href={`/explore?tag=${encodeURIComponent(tag.name)}`} className="hover:text-accent">
              #{tag.name}
            </Link>
          ))}
        </div>
        {!isOwner && isPublic && <ReportButton kind="note" id={note.id} signedIn={!!user} alreadyReported={state.reported} />}
      </footer>
    </article>
  );
}
