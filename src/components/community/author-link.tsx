import Link from "next/link";
import { Avatar } from "@/components/avatar";
import type { Author } from "@/lib/community";
import { cn } from "@/lib/utils";

export function AuthorLink({
  author,
  size = "xs",
  showName = true,
  className,
}: {
  author: Author;
  size?: "xs" | "sm" | "md";
  showName?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={`/u/${author.username}`}
      className={cn("touch relative z-10 inline-flex min-w-0 items-center gap-2 hover:text-accent", className)}
    >
      <Avatar user={author} size={size} />
      {showName && (
        <span className="min-w-0 truncate">
          <span className="font-medium text-ink">{author.name}</span>{" "}
          <span className="text-muted">@{author.username}</span>
        </span>
      )}
    </Link>
  );
}
