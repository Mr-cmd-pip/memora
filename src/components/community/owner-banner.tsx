import Link from "next/link";
import { EyeOff, Link2, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shown to the owner on a public page: who can see it, or that a moderator removed it. */
export function OwnerBanner({ kind, id, visibility, removed }: { kind: "note" | "deck"; id: string; visibility: string; removed: boolean }) {
  const manage = kind === "note" ? `/notes/${id}` : `/decks/${id}`;
  if (removed)
    return (
      <div className="mb-6 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
        <p className="inline-flex items-center gap-2 font-medium">
          <EyeOff className="h-4 w-4" aria-hidden /> A moderator removed this {kind} from the community.
        </p>
        <p className="mt-1 text-ink-soft">Only you can see it now, and it can&apos;t be shared again. You can keep using it privately.</p>
      </div>
    );
  if (visibility === "PUBLIC") return null;
  const unlisted = visibility === "UNLISTED";
  return (
    <div
      className={cn(
        "mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
        unlisted ? "border-line bg-sunken text-ink-soft" : "border-warning-line bg-warning-soft text-warning-ink",
      )}
    >
      <span className="inline-flex items-center gap-2">
        {unlisted ? <Link2 className="h-4 w-4" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />}
        {unlisted
          ? `Unlisted: anyone with the link can open this ${kind}, but it isn't shown in Explore, search or your profile.`
          : `Only you can see this ${kind}. Make it public or unlisted to share it.`}
      </span>
      <Link href={manage} className="font-medium underline">Manage visibility</Link>
    </div>
  );
}
