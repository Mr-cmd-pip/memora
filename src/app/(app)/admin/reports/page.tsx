import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpenText, Flag, Layers } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { moderationQueue, type ModerationItem } from "@/lib/moderation";
import { REPORT_REASONS, type ReportReason } from "@/lib/validation";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { VisibilityBadge } from "@/components/community/visibility-badge";
import { ModerationActions } from "@/components/admin/moderation-actions";
import { formatDate, pluralize, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Moderation", robots: { index: false } };

export default async function ModerationPage() {
  const user = await requireUser("/admin/reports");
  if (!isAdmin(user)) notFound();
  const { reported, removed, featured } = await moderationQueue();

  return (
    <div className="mx-auto max-w-5xl animate-fade-up space-y-10 px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Moderation</h1>
        <p className="mt-1 text-sm text-muted">
          Reports from the community, removed items and featured picks. Reporters stay anonymous to owners.
        </p>
      </header>

      <section aria-labelledby="open-h" className="space-y-3">
        <h2 id="open-h" className="flex items-center gap-2 font-medium">
          <Flag className="h-4 w-4 text-accent" aria-hidden /> Open reports
          {reported.length > 0 && <Badge tone="warning">{reported.length}</Badge>}
        </h2>
        {reported.length === 0 ? (
          <EmptyState title="No open reports" description="New reports from the community will appear here." />
        ) : (
          <ul className="space-y-3">
            {reported.map((i) => (
              <li key={`${i.kind}:${i.id}`}>
                <ItemCard item={i} showReports />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="featured-h" className="space-y-3">
        <h2 id="featured-h" className="font-medium">Featured on Explore</h2>
        {featured.length === 0 ? (
          <p className="text-sm text-muted">
            Nothing is featured, so Explore doesn&apos;t show a Featured section. Open a public note or deck and choose Feature.
          </p>
        ) : (
          <ul className="space-y-3">
            {featured.map((i) => (
              <li key={`${i.kind}:${i.id}`}>
                <ItemCard item={i} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="removed-h" className="space-y-3">
        <h2 id="removed-h" className="font-medium">Removed</h2>
        {removed.length === 0 ? (
          <p className="text-sm text-muted">Nothing has been removed.</p>
        ) : (
          <ul className="space-y-3">
            {removed.map((i) => (
              <li key={`${i.kind}:${i.id}`}>
                <ItemCard item={i} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ItemCard({ item, showReports }: { item: ModerationItem; showReports?: boolean }) {
  const Icon = item.kind === "note" ? BookOpenText : Layers;
  const href = item.kind === "note" ? `/n/${item.id}` : `/d/${item.id}`;
  const listed = item.visibility === "PUBLIC" && !item.removedAt;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Icon className="h-3.5 w-3.5" aria-hidden /> {item.kind === "note" ? "Note" : "Deck"} by @{item.owner.username}
          </p>
          <Link href={href} className="mt-0.5 block font-semibold text-ink hover:text-accent">
            {item.title}
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <VisibilityBadge visibility={item.visibility} removed={!!item.removedAt} />
            {item.visibility === "PRIVATE" && !item.removedAt && <Badge>Private</Badge>}
            {item.removedAt && <span>Removed {formatDate(item.removedAt)}</span>}
            {item.featuredAt && <span>Featured {formatDate(item.featuredAt)}</span>}
            {item.openReports > 0 && <span>{pluralize(item.openReports, "open report")}</span>}
          </div>
        </div>
        <ModerationActions
          kind={item.kind}
          id={item.id}
          removed={!!item.removedAt}
          featured={!!item.featuredAt}
          listed={listed}
          openReports={item.openReports}
        />
      </div>
      {showReports && item.reports.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
          {item.reports.map((r) => (
            <li key={r.id}>
              <span className="font-medium">{REPORT_REASONS[r.reason as ReportReason] ?? r.reason}</span>
              <span className="text-muted"> · @{r.reporter} · {timeAgo(r.createdAt)}</span>
              {r.details && <p className="mt-0.5 whitespace-pre-wrap text-ink-soft">{r.details}</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
