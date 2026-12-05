import Link from "next/link";
import type { ReactNode } from "react";
import { Folder, Pin, Star } from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import type { Snippet } from "@/lib/note-search";
import { timeAgo } from "@/lib/utils";
import { VisibilityBadge } from "@/components/community/visibility-badge";

export type NoteSummary = {
  id: string;
  title: string;
  description: string;
  subject: string;
  /** The stored excerpt (start of the note's Markdown), not the full content. */
  excerpt: string;
  isDraft: boolean;
  visibility?: string;
  removedAt?: Date | null;
  updatedAt: Date;
  tags: string[];
  folderId?: string | null;
  pinnedAt?: Date | null;
  favoritedAt?: Date | null;
  deletedAt?: Date | null;
};

function excerpt(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~\-\[\]()!|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

/**
 * One note in a list. The title link is stretched over the whole card, so the card is one click
 * target while the action buttons inside stay separate, focusable controls.
 */
export function NoteCard({
  note,
  actions,
  snippet,
  title,
  folderPath,
  footer,
}: {
  note: NoteSummary;
  /** Buttons in the card's corner (pin, favorite, menu). */
  actions?: ReactNode;
  /** Search result: text around the match, with matches highlighted. */
  snippet?: Snippet;
  /** Search result: the title with matches highlighted. */
  title?: Snippet;
  /** Shown in search results and Favorites, where notes from many folders mix. */
  folderPath?: string;
  /** Replaces the updated time (e.g. "Deleted 3 days ago" in the trash). */
  footer?: ReactNode;
}) {
  const href = note.deletedAt ? null : note.isDraft ? `/notes/${note.id}/edit` : `/notes/${note.id}`;
  const blurb = note.description || excerpt(note.excerpt);
  const heading = title?.length ? <Marked parts={title} /> : note.title || <span className="text-muted italic">Untitled note</span>;
  return (
    <Card className="group relative flex h-full flex-col p-4 transition-colors has-[a.note-link:hover]:border-line-strong has-[a.note-link:focus-visible]:outline-2 has-[a.note-link:focus-visible]:outline-offset-2 has-[a.note-link:focus-visible]:outline-accent">
      <div className="flex items-start justify-between gap-2">
        <h3 className="line-clamp-2 min-w-0 text-read leading-snug font-semibold text-ink">
          {href ? (
            <Link
              href={href}
              className="note-link outline-none after:absolute after:inset-0 after:rounded-[inherit] after:content-[''] hover:text-accent"
            >
              {heading}
            </Link>
          ) : (
            heading
          )}
        </h3>
        <div className="relative z-10 -mt-1 -mr-1 flex shrink-0 items-center">
          {note.isDraft ? (
            <Badge tone="warning" className="mr-1">Draft</Badge>
          ) : note.visibility ? (
            <VisibilityBadge visibility={note.visibility} removed={!!note.removedAt} className="mr-1" />
          ) : null}
          {actions ?? (
            <>
              {note.pinnedAt && <Pin className="h-4 w-4 text-accent" aria-label="Pinned" />}
              {note.favoritedAt && <Star className="h-4 w-4 fill-warning text-warning-ink" aria-label="Favorite" />}
            </>
          )}
        </div>
      </div>
      {snippet?.length ? (
        <p className="mt-1.5 line-clamp-3 text-sm text-muted">
          <Marked parts={snippet} />
        </p>
      ) : (
        blurb && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{blurb}</p>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4 text-xs text-muted">
        {folderPath && (
          <span className="inline-flex max-w-full items-center gap-1 truncate">
            <Folder className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="sr-only">Folder: </span>
            {folderPath}
          </span>
        )}
        {note.subject && <Badge tone="accent">{note.subject}</Badge>}
        {note.tags.slice(0, 3).map((t) => (
          <span key={t}>#{t}</span>
        ))}
        {note.tags.length > 3 && <span>+{note.tags.length - 3}</span>}
        <span className="ml-auto">{footer ?? timeAgo(note.updatedAt)}</span>
      </div>
    </Card>
  );
}

function Marked({ parts }: { parts: Snippet }) {
  return (
    <>
      {parts.map((p, i) =>
        p.highlight ? (
          <mark key={i} className="rounded-sm bg-warning-soft px-0.5 text-ink">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}
