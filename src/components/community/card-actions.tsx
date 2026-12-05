"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Bookmark, ScanEye as Peek } from "lucide-react";
import { toggleSave } from "@/actions/community";
import { loadPreview } from "@/actions/explore";
import type { Preview } from "@/lib/explore";
import { ButtonLink } from "@/components/ui/button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { DuplicateDeckButton } from "./duplicate-deck-button";
import { cn, pluralize } from "@/lib/utils";

type Kind = "note" | "deck";
// Above the card's full-size link, so these buttons get the click.
const small =
  "touch relative z-10 inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-xs text-muted transition-colors hover:bg-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-60";

/** Bookmark toggle with the item's save count. Signed-out visitors are sent to log in. */
export function BookmarkToggle({
  kind,
  id,
  title,
  initialSaved,
  initialCount,
  signedIn,
}: {
  kind: Kind;
  id: string;
  title: string;
  initialSaved: boolean;
  initialCount: number;
  signedIn: boolean;
}) {
  const toast = useToast();
  const pathname = usePathname();
  const [state, setState] = useState({ saved: initialSaved, count: initialCount });
  const [pending, start] = useTransition();
  // The same item can be on screen twice (Trending and Recently published). After a toggle the
  // server re-renders the page, so take its fresh values rather than keeping stale local ones.
  const [synced, setSynced] = useState({ initialSaved, initialCount });
  if (synced.initialSaved !== initialSaved || synced.initialCount !== initialCount) {
    setSynced({ initialSaved, initialCount });
    setState({ saved: initialSaved, count: initialCount });
  }
  // The name stays the same; aria-pressed says whether it is on. Changing both would announce the state twice.
  const label = `Bookmark “${title}”. ${pluralize(state.count, "save")}`;

  if (!signedIn)
    return (
      <Link href={`/login?next=${encodeURIComponent(pathname)}`} className={small} aria-label={`Log in to bookmark “${title}”. ${pluralize(state.count, "save")}`}>
        <Bookmark className="h-3.5 w-3.5" aria-hidden /> <span className="tabular-nums">{state.count}</span>
      </Link>
    );

  return (
    <button
      type="button"
      className={cn(small, state.saved && "text-accent hover:text-accent")}
      aria-pressed={state.saved}
      aria-label={label}
      title={state.saved ? "Bookmarked" : "Bookmark"}
      disabled={pending}
      onClick={() => {
        const prev = state;
        setState({ saved: !prev.saved, count: prev.count + (prev.saved ? -1 : 1) });
        start(async () => {
          try {
            const res = await toggleSave(kind, id);
            if (res.ok) {
              setState({ saved: res.data.saved, count: res.data.saves });
              toast.success(res.data.saved ? "Bookmarked. Find it under Saved." : "Bookmark removed");
            } else {
              setState(prev);
              toast.error(res.error);
            }
          } catch {
            setState(prev);
            toast.error("Couldn't update the bookmark. Try again.");
          }
        });
      }}
    >
      <Bookmark className={cn("h-3.5 w-3.5", state.saved && "fill-current")} aria-hidden />
      <span className="tabular-nums">{state.count}</span>
    </button>
  );
}

/** "Preview" opens a dialog with the deck's first cards or the start of the note. */
export function PreviewButton({ kind, id, title, signedIn, own }: { kind: Kind; id: string; title: string; signedIn: boolean; own: boolean }) {
  const dialog = useDialog();
  const [data, setData] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const href = kind === "note" ? `/n/${id}` : `/d/${id}`;

  function open() {
    dialog.open();
    if (data) return;
    setError(null);
    start(async () => {
      try {
        const res = await loadPreview(kind, id);
        if (res.ok) setData(res.data.preview);
        else setError(res.error);
      } catch {
        setError("Couldn't load the preview. Try again.");
      }
    });
  }

  return (
    <>
      <button type="button" className={small} onClick={open} aria-label={`Preview “${title}”`} aria-haspopup="dialog">
        <Peek className="h-3.5 w-3.5" aria-hidden /> Preview
      </button>
      <Dialog
        control={dialog}
        size="lg"
        title={title || "Untitled"}
        description={data?.description || undefined}
        footer={
          <>
            {kind === "deck" && !own && data && <DuplicateDeckButton id={id} signedIn={signedIn} />}
            <ButtonLink href={href}>Open {kind}</ButtonLink>
          </>
        }
      >
        <div aria-live="polite" aria-busy={pending}>
          {pending && !data && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Spinner className="h-4 w-4" /> Loading preview…
            </p>
          )}
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          {data?.kind === "deck" &&
            (data.cards.length ? (
              <>
                <ol className="space-y-2">
                  {data.cards.map((c, i) => (
                    <li key={i} className="grid gap-1 rounded-lg border border-line p-3 text-sm sm:grid-cols-2 sm:gap-4">
                      <p className="font-medium whitespace-pre-wrap">{c.question}</p>
                      <p className="whitespace-pre-wrap text-ink-soft">{c.answer}</p>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-xs text-muted">
                  {data.cardCount > data.cards.length
                    ? `Showing ${data.cards.length} of ${pluralize(data.cardCount, "card")}.`
                    : `All ${pluralize(data.cardCount, "card")}.`}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted">This deck has no cards.</p>
            ))}
          {data?.kind === "note" &&
            (data.excerpt.trim() ? (
              <>
                {/* The stored excerpt is raw Markdown; shown as plain text, never as HTML. */}
                <p className="max-h-80 overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap text-ink-soft">{data.excerpt.trim()}</p>
                <p className="mt-3 text-xs text-muted">The beginning of the note. Open it to read the rest, formatted.</p>
              </>
            ) : (
              <p className="text-sm text-muted">This note has no content.</p>
            ))}
        </div>
      </Dialog>
    </>
  );
}
