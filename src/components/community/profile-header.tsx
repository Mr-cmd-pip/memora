import { CalendarDays } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { Card } from "@/components/ui/card";
import { formatDate, pluralize } from "@/lib/utils";

export function ProfileHeader({
  user,
  stats,
  actions,
}: {
  user: { id: string; name: string; username: string; bio: string; avatarVersion: number; createdAt: Date };
  stats: { notes: number; decks: number; likes: number; saves: number; views: number; copies: number; ratingCount: number; rating: number };
  actions?: React.ReactNode;
}) {
  const tiles = [
    ["Public notes", stats.notes],
    ["Public decks", stats.decks],
    ["Likes received", stats.likes],
    ["Times saved", stats.saves],
    ["Views", stats.views],
    ["Deck copies", stats.copies],
    ["Average rating", stats.ratingCount ? `${stats.rating.toFixed(1)}★` : "–", stats.ratingCount ? pluralize(stats.ratingCount, "rating") : "No ratings yet"],
  ] as const;
  return (
    <div>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <Avatar user={user} size="xl" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{user.name}</h1>
          <p className="text-muted">@{user.username}</p>
          {user.bio && <p className="mt-2 max-w-xl text-pretty">{user.bio}</p>}
          <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden /> Joined {formatDate(user.createdAt)}
          </p>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-2 min-[30rem]:grid-cols-4 lg:grid-cols-7">
        {tiles.map(([label, value, note]) => (
          // The label comes first for screen readers; the number is shown first.
          <Card key={label} className="flex flex-col-reverse justify-end px-3 py-3">
            <dt className="mt-0.5 text-xs text-muted">
              {label}
              {note && <span className="block">{note}</span>}
            </dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </Card>
        ))}
      </dl>
    </div>
  );
}
