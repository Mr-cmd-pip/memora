import { cn } from "@/lib/utils";

const px = { xs: 24, sm: 32, md: 40, lg: 80, xl: 96 } as const;
const sizes = { xs: "h-6 w-6 text-2xs", sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-20 w-20 text-2xl", xl: "h-24 w-24 text-3xl" };

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** Profile picture, or initials when none is set. */
export function Avatar({
  user,
  size = "sm",
  className,
}: {
  user: { id: string; name: string; avatarVersion: number };
  size?: keyof typeof sizes;
  className?: string;
}) {
  const base = cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full", sizes[size], className);
  // avatarVersion is 0 when there's no picture, otherwise the upload timestamp.
  if (user.avatarVersion > 0) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/avatars/${user.id}?v=${user.avatarVersion}`}
        alt=""
        width={px[size]}
        height={px[size]}
        loading="lazy"
        decoding="async"
        className={cn(base, "bg-line object-cover")}
      />
    );
  }
  return (
    <span className={cn(base, "bg-line font-semibold text-ink-soft")} aria-hidden>
      {initials(user.name)}
    </span>
  );
}
