import type { Metadata } from "next";
import Link from "next/link";
import { Bookmark, ExternalLink, Eye, Heart, Pencil, Settings } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { contributionStats } from "@/lib/profile";
import { ProfileHeader } from "@/components/community/profile-header";
import { VisibilityControl } from "@/components/community/visibility-control";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { cn, pluralize, timeAgo } from "@/lib/utils";
import type { Visibility } from "@/lib/validation";
import { ownNote } from "@/lib/community";

export const metadata: Metadata = { title: "Profile" };

type Row = {
  kind: "note" | "deck";
  id: string;
  title: string;
  subject: string;
  visibility: Visibility;
  removed: boolean;
  isDraft: boolean;
  updatedAt: Date;
  likes: number;
  saves: number;
  views: number;
  meta?: string;
};

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string; show?: string }> }) {
  const user = await requireUser();
  const { tab, show } = await searchParams;
  const active = tab === "decks" ? "decks" : "notes";
  const onlyPublic = show === "public";
  const _count = { select: { likes: true, saves: true, views: true } } as const;

  const [stats, notes, decks] = await Promise.all([
    contributionStats(user.id),
    db.note.findMany({
      where: { ...ownNote(user.id), ...(onlyPublic ? { visibility: { not: "PRIVATE" } } : {}) },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, subject: true, visibility: true, isDraft: true, removedAt: true, updatedAt: true, _count },
    }),
    db.deck.findMany({
      where: { userId: user.id, ...(onlyPublic ? { visibility: { not: "PRIVATE" } } : {}) },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        subject: true,
        visibility: true,
        removedAt: true,
        updatedAt: true,
        _count: { select: { likes: true, saves: true, views: true, cards: true } },
      },
    }),
  ]);

  const rows: Row[] =
    active === "notes"
      ? notes.map((n) => ({
          kind: "note",
          id: n.id,
          title: n.title,
          subject: n.subject,
          visibility: n.visibility as Visibility,
          removed: !!n.removedAt,
          isDraft: n.isDraft,
          updatedAt: n.updatedAt,
          ...n._count,
        }))
      : decks.map((d) => ({
          kind: "deck",
          id: d.id,
          title: d.title,
          subject: d.subject,
          visibility: d.visibility as Visibility,
          removed: !!d.removedAt,
          isDraft: false,
          updatedAt: d.updatedAt,
          likes: d._count.likes,
          saves: d._count.saves,
          views: d._count.views,
          meta: pluralize(d._count.cards, "card"),
        }));

  const q = (patch: { tab?: string; show?: string }) => {
    const p = new URLSearchParams();
    const t = patch.tab ?? active;
    const s = "show" in patch ? patch.show : onlyPublic ? "public" : undefined;
    if (t === "decks") p.set("tab", "decks");
    if (s) p.set("show", s);
    const str = p.toString();
    return str ? `/profile?${str}` : "/profile";
  };

  return (
    <div className="animate-fade-up">
      <ProfileHeader
        user={user}
        stats={stats}
        actions={
          <>
            <ButtonLink href={`/u/${user.username}`} variant="secondary">
              <ExternalLink className="h-4 w-4" aria-hidden /> Public profile
            </ButtonLink>
            <ButtonLink href="/settings" variant="secondary">
              <Settings className="h-4 w-4" aria-hidden /> Edit profile
            </ButtonLink>
          </>
        }
      />

      <div className="mt-10 mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-medium">Manage your materials</h2>
          <p className="text-sm text-muted">Choose what&apos;s public. Only you can edit or delete your materials.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <nav className="inline-flex rounded-lg bg-sunken p-0.5 text-sm font-medium" aria-label="Material type">
            {(
              [
                ["notes", `Notes (${notes.length})`],
                ["decks", `Decks (${decks.length})`],
              ] as const
            ).map(([v, label]) => (
              <Link
                key={v}
                href={q({ tab: v })}
                aria-current={active === v ? "page" : undefined}
                className={cn("rounded-md px-3 py-1.5", active === v ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink")}
              >
                {label}
              </Link>
            ))}
          </nav>
          <Link
            href={q({ show: onlyPublic ? undefined : "public" })}
            className={cn(
              "inline-flex items-center rounded-lg border px-3 text-sm",
              onlyPublic ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-muted hover:text-ink",
            )}
            aria-current={onlyPublic ? "true" : undefined}
          >
            Shared only
          </Link>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title={onlyPublic ? "Nothing shared yet" : active === "notes" ? "No notes yet" : "No decks yet"}
          description="Switch a note or deck to Public to list it in Explore, or to Unlisted to share it by link only."
          action={
            <ButtonLink href={active === "notes" ? "/notes/new" : "/decks/new"} variant="secondary">
              {active === "notes" ? "Create a note" : "Create a deck"}
            </ButtonLink>
          }
        />
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const manageHref = r.kind === "note" ? (r.isDraft ? `/notes/${r.id}/edit` : `/notes/${r.id}`) : `/decks/${r.id}`;
            const editHref = r.kind === "note" ? `/notes/${r.id}/edit` : `/decks/${r.id}/edit`;
            return (
              <li key={r.id}>
                <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={manageHref} className="touch-pad truncate font-medium hover:text-accent">
                        {r.title || "Untitled"}
                      </Link>
                      {r.isDraft && <Badge tone="warning">Draft</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      {r.subject && <span>{r.subject}</span>}
                      {r.meta && <span>{r.meta}</span>}
                      <span>Updated {timeAgo(r.updatedAt)}</span>
                      <span className="inline-flex items-center gap-1"><Heart className="h-3 w-3" aria-hidden />{r.likes}</span>
                      <span className="inline-flex items-center gap-1"><Bookmark className="h-3 w-3" aria-hidden />{r.saves}</span>
                      <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" aria-hidden />{r.views}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {r.isDraft ? (
                      <span className="text-xs text-muted">Save the draft to publish</span>
                    ) : (
                      <VisibilityControl kind={r.kind} id={r.id} initial={r.visibility} removed={r.removed} compact />
                    )}
                    <ButtonLink href={editHref} variant="ghost" size="sm" aria-label={`Edit ${r.title || "untitled"}`}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                    </ButtonLink>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
