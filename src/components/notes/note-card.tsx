import Link from "next/link";
import { Badge, Card } from "@/components/ui/card";
import { timeAgo } from "@/lib/utils";

export type NoteSummary = {
  id: string;
  title: string;
  description: string;
  subject: string;
  /** The stored excerpt (start of the note's Markdown), not the full content. */
  excerpt: string;
  isDraft: boolean;
  visibility?: string;
  updatedAt: Date;
  tags: string[];
};

function excerpt(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~\-\[\]()!|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

export function NoteCard({ note }: { note: NoteSummary }) {
  const href = note.isDraft ? `/notes/${note.id}/edit` : `/notes/${note.id}`;
  const blurb = note.description || excerpt(note.excerpt);
  return (
    <Link href={href} className="group block focus-visible:outline-none">
      <Card className="flex h-full flex-col p-4 transition-colors group-hover:border-line-strong group-focus-visible:ring-3 group-focus-visible:ring-accent/30">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-read leading-snug font-semibold text-ink group-hover:text-accent">
            {note.title || <span className="text-muted italic">Untitled note</span>}
          </h3>
          {note.isDraft ? (
            <Badge tone="warning">Draft</Badge>
          ) : note.visibility === "PUBLIC" ? (
            <Badge tone="success">Public</Badge>
          ) : null}
        </div>
        {blurb && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{blurb}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4 text-xs text-muted">
          {note.subject && <Badge tone="accent">{note.subject}</Badge>}
          {note.tags.slice(0, 3).map((t) => (
            <span key={t}>#{t}</span>
          ))}
          {note.tags.length > 3 && <span>+{note.tags.length - 3}</span>}
          <span className="ml-auto">{timeAgo(note.updatedAt)}</span>
        </div>
      </Card>
    </Link>
  );
}
