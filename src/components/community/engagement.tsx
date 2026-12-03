"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Bookmark, Eye, Heart } from "lucide-react";
import { toggleLike, toggleSave } from "@/actions/community";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Kind = "note" | "deck";

const pill =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60";

function LoginToInteract({ icon, count, label }: { icon: React.ReactNode; count: number; label: string }) {
  const pathname = usePathname();
  return (
    <Link
      href={`/login?next=${encodeURIComponent(pathname)}`}
      className={cn(pill, "border-line bg-surface text-stone-600 hover:bg-stone-50")}
      aria-label={`${label} (log in required). ${count}`}
      title="Log in to interact"
    >
      {icon}
      <span className="tabular-nums">{count}</span>
    </Link>
  );
}

export function LikeButton({
  kind,
  id,
  initialLiked,
  initialCount,
  signedIn,
  disabled,
}: {
  kind: Kind;
  id: string;
  initialLiked: boolean;
  initialCount: number;
  signedIn: boolean;
  disabled?: boolean;
}) {
  const toast = useToast();
  const [liked, setLiked] = useState(initialLiked);
  const [count, setCount] = useState(initialCount);
  const [pending, start] = useTransition();

  if (!signedIn) return <LoginToInteract icon={<Heart className="h-4 w-4" />} count={count} label="Like" />;

  function onClick() {
    const prev = { liked, count };
    setLiked(!liked);
    setCount(count + (liked ? -1 : 1));
    start(async () => {
      try {
        const res = await toggleLike(kind, id);
        if (res.ok) {
          setLiked(res.data.liked);
          setCount(res.data.likes);
        } else {
          setLiked(prev.liked);
          setCount(prev.count);
          toast.error(res.error);
        }
      } catch {
        setLiked(prev.liked);
        setCount(prev.count);
        toast.error("Couldn't update like. Try again.");
      }
    });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending || disabled}
      aria-pressed={liked}
      aria-label={`${liked ? "Unlike" : "Like"}. ${count} ${count === 1 ? "like" : "likes"}`}
      className={cn(
        pill,
        liked ? "border-rose-200 bg-rose-50 text-rose-600" : "border-line bg-surface text-stone-600 hover:bg-stone-50",
      )}
    >
      <Heart className={cn("h-4 w-4", liked && "fill-current")} aria-hidden />
      <span className="tabular-nums">{count}</span>
    </button>
  );
}

export function SaveButton({
  kind,
  id,
  initialSaved,
  initialCount,
  signedIn,
  disabled,
}: {
  kind: Kind;
  id: string;
  initialSaved: boolean;
  initialCount: number;
  signedIn: boolean;
  disabled?: boolean;
}) {
  const toast = useToast();
  const [saved, setSaved] = useState(initialSaved);
  const [count, setCount] = useState(initialCount);
  const [pending, start] = useTransition();

  if (!signedIn) return <LoginToInteract icon={<Bookmark className="h-4 w-4" />} count={count} label="Save" />;

  function onClick() {
    const prev = { saved, count };
    setSaved(!saved);
    setCount(count + (saved ? -1 : 1));
    start(async () => {
      try {
        const res = await toggleSave(kind, id);
        if (res.ok) {
          setSaved(res.data.saved);
          setCount(res.data.saves);
          toast.success(res.data.saved ? "Saved to your library" : "Removed from saved");
        } else {
          setSaved(prev.saved);
          setCount(prev.count);
          toast.error(res.error);
        }
      } catch {
        setSaved(prev.saved);
        setCount(prev.count);
        toast.error("Couldn't update. Try again.");
      }
    });
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending || disabled}
      aria-pressed={saved}
      aria-label={`${saved ? "Remove from saved" : "Save"}. ${count} ${count === 1 ? "save" : "saves"}`}
      className={cn(
        pill,
        saved ? "border-accent/30 bg-accent-soft text-accent" : "border-line bg-surface text-stone-600 hover:bg-stone-50",
      )}
    >
      <Bookmark className={cn("h-4 w-4", saved && "fill-current")} aria-hidden />
      <span className="tabular-nums">{saved ? "Saved" : "Save"}</span>
      <span className="text-xs tabular-nums opacity-70">{count}</span>
    </button>
  );
}

export function ViewCount({ count }: { count: number }) {
  return (
    <span className="inline-flex h-9 items-center gap-1.5 px-1 text-sm text-muted" aria-label={`${count} views`}>
      <Eye className="h-4 w-4" aria-hidden />
      <span className="tabular-nums">{count}</span>
    </span>
  );
}
