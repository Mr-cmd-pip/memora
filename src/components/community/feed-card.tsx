import Link from "next/link";
import { BookOpenText, Bookmark, Eye, Heart, Layers } from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import { AuthorLink } from "./author-link";
import type { FeedItem } from "@/lib/explore";
import { pluralize, timeAgo } from "@/lib/utils";

export function FeedCard({ item, hideAuthor }: { item: FeedItem; hideAuthor?: boolean }) {
  const href = item.kind === "note" ? `/n/${item.id}` : `/d/${item.id}`;
  const Icon = item.kind === "note" ? BookOpenText : Layers;
  const blurb = item.description || item.excerpt;
  return (
    <Card className="group relative flex h-full flex-col p-4 transition-colors hover:border-line-strong">
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1 font-medium text-ink-soft">
          <Icon className="h-3.5 w-3.5" aria-hidden />
          {item.kind === "note" ? "Note" : "Deck"}
        </span>
        {item.kind === "deck" && <span>{pluralize(item.cardCount ?? 0, "card")}</span>}
        <time className="ml-auto" dateTime={item.publishedAt.toISOString()}>{timeAgo(item.publishedAt)}</time>
      </div>
      <Link href={href} className="mt-2 after:absolute after:inset-0">
        <h3 className="line-clamp-2 text-read leading-snug font-semibold text-ink group-hover:text-accent">{item.title || "Untitled"}</h3>
      </Link>
      {blurb && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{blurb}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted">
        {item.category && <Badge>{item.category}</Badge>}
        {item.subject && <Badge tone="accent">{item.subject}</Badge>}
        {item.tags.slice(0, 3).map((t) => (
          <span key={t}>#{t}</span>
        ))}
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-xs">
        {hideAuthor ? <span /> : <AuthorLink author={item.author} />}
        <div className="flex shrink-0 items-center gap-3 text-muted tabular-nums">
          <span className="inline-flex items-center gap-1" aria-label={`${item.likes} likes`}>
            <Heart className="h-3.5 w-3.5" aria-hidden /> {item.likes}
          </span>
          <span className="inline-flex items-center gap-1" aria-label={`${item.saves} saves`}>
            <Bookmark className="h-3.5 w-3.5" aria-hidden /> {item.saves}
          </span>
          <span className="inline-flex items-center gap-1" aria-label={`${item.views} views`}>
            <Eye className="h-3.5 w-3.5" aria-hidden /> {item.views}
          </span>
        </div>
      </div>
    </Card>
  );
}

export function FeedGrid({ items, hideAuthor }: { items: FeedItem[]; hideAuthor?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((i) => (
        <FeedCard key={`${i.kind}:${i.id}`} item={i} hideAuthor={hideAuthor} />
      ))}
    </div>
  );
}
