import Link from "next/link";
import { BookOpenText, CopyPlus, Eye, Heart, Layers, Sparkles, Star } from "lucide-react";
import { Badge, Card } from "@/components/ui/card";
import { AuthorLink } from "./author-link";
import { BookmarkToggle, PreviewButton } from "./card-actions";
import type { FeedItem } from "@/lib/explore";
import { pluralize, timeAgo } from "@/lib/utils";

/** Who is looking: drives the bookmark state and hides "Copy" on your own decks. */
export type Viewer = { id: string } | null;

/** Card titles are headings. Pass 2 when the page has no section heading above the cards, so levels never skip. */
export type HeadingLevel = 2 | 3;

export function FeedCard({ item, hideAuthor, viewer, headingLevel = 3 }: { item: FeedItem; hideAuthor?: boolean; viewer?: Viewer; headingLevel?: HeadingLevel }) {
  const Heading = `h${headingLevel}` as const;
  const href = item.kind === "note" ? `/n/${item.id}` : `/d/${item.id}`;
  const Icon = item.kind === "note" ? BookOpenText : Layers;
  const blurb = item.description || item.excerpt;
  const title = item.title || "Untitled";
  return (
    <Card className="group relative flex h-full flex-col transition-colors hover:border-line-strong">
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-2 text-xs text-muted">
          <Badge className="gap-1.5">
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {item.kind === "note" ? "Note" : "Deck"}
          </Badge>
          {item.kind === "deck" && <span>{pluralize(item.cardCount ?? 0, "card")}</span>}
          {item.featured && (
            <span className="inline-flex items-center gap-1 font-medium text-accent">
              <Sparkles className="h-3 w-3" aria-hidden /> Featured
            </span>
          )}
          <span className="ml-auto -my-1 -mr-1.5">
            <PreviewButton kind={item.kind} id={item.id} title={title} signedIn={viewer !== undefined && viewer !== null} own={viewer?.id === item.author.id} />
          </span>
        </div>
        <Link href={href} className="mt-3 after:absolute after:inset-0">
          <Heading className="line-clamp-2 text-read leading-snug font-semibold text-ink group-hover:text-accent">{title}</Heading>
        </Link>
        {blurb && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{blurb}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {item.category && <Badge>{item.category}</Badge>}
          {item.subject && <Badge tone="accent">{item.subject}</Badge>}
          {item.tags.slice(0, 3).map((t) => (
            <span key={t}>#{t}</span>
          ))}
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 rounded-b-xl border-t border-line bg-canvas/50 px-4 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-1.5 text-muted">
          {hideAuthor ? null : <AuthorLink author={item.author} />}
          <time className="shrink-0" dateTime={item.publishedAt.toISOString()}>
            {hideAuthor ? "" : "· "}
            {timeAgo(item.publishedAt)}
          </time>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 text-muted tabular-nums">
          {item.ratingCount > 0 && (
            <span className="inline-flex items-center gap-1" aria-label={`Rated ${item.rating.toFixed(1)} out of 5 by ${pluralize(item.ratingCount, "person", "people")}`}>
              <Star className="h-3.5 w-3.5 fill-warning text-warning-ink" aria-hidden /> {item.rating.toFixed(1)}
            </span>
          )}
          <span className="inline-flex items-center gap-1" aria-label={pluralize(item.likes, "like")}>
            <Heart className="h-3.5 w-3.5" aria-hidden /> {item.likes}
          </span>
          {!!item.copies && (
            <span className="hidden items-center gap-1 sm:inline-flex" aria-label={`Copied ${pluralize(item.copies, "time")}`}>
              <CopyPlus className="h-3.5 w-3.5" aria-hidden /> {item.copies}
            </span>
          )}
          <span className="inline-flex items-center gap-1" aria-label={pluralize(item.views, "view")}>
            <Eye className="h-3.5 w-3.5" aria-hidden /> {item.views}
          </span>
          <span className="-mr-1.5">
            <BookmarkToggle
              kind={item.kind}
              id={item.id}
              title={title}
              initialSaved={!!item.saved}
              initialCount={item.saves}
              signedIn={viewer !== undefined && viewer !== null}
            />
          </span>
        </div>
      </div>
    </Card>
  );
}

export function FeedGrid({ items, hideAuthor, viewer, headingLevel }: { items: FeedItem[]; hideAuthor?: boolean; viewer?: Viewer; headingLevel?: HeadingLevel }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 min-[120rem]:grid-cols-4">
      {items.map((i) => (
        <FeedCard key={`${i.kind}:${i.id}`} item={i} hideAuthor={hideAuthor} viewer={viewer} headingLevel={headingLevel} />
      ))}
    </div>
  );
}
