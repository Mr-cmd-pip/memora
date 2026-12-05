import type { CSSProperties, ReactNode } from "react";
import { Skeleton } from "./card";
import { cn } from "@/lib/utils";

/*
 * Loading placeholders built from the same layout classes as the pages they stand in for.
 * Text placeholders sit inside an element with the real text's size and line height, so each
 * line takes exactly the height the text will, at every breakpoint. Card, grid and button
 * classes are copied from the page, so columns and gaps match too.
 */

/** The wrapper every loading screen uses: announces "Loading…" once and fades in after a beat. */
export function LoadingShell({ children, label = "Loading", className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={cn("skeleton-shell", className)}>
      <span className="sr-only">{label}…</span>
      <div aria-hidden>{children}</div>
    </div>
  );
}

/** One line of text. `className` carries the real text's size and line height; `w` is the line's length. */
export function Line({ className, w = "60%" }: { className?: string; w?: string }) {
  return (
    <div className={className}>
      <span className="skeleton inline-block h-[0.75em] max-w-full rounded-sm align-middle" style={{ width: w } as CSSProperties} />
    </div>
  );
}

/** A paragraph: several lines, the last one shorter. */
export function Lines({ count, className, last = "55%" }: { count: number; className?: string; last?: string }) {
  return (
    <div className={className}>
      {Array.from({ length: count }, (_, i) => (
        <Line key={i} w={i === count - 1 ? last : "100%"} />
      ))}
    </div>
  );
}

/** A button: same heights as buttonClass sizes (sm 32px, md 40px). */
export function ButtonBone({ w = "7rem", size = "md", className }: { w?: string; size?: "sm" | "md"; className?: string }) {
  // Pass w="" to size it with classes instead (for widths that change at a breakpoint).
  return <Skeleton className={cn(size === "sm" ? "h-8" : "h-10", "shrink-0 rounded-lg", className)} style={w ? { width: w } : undefined} />;
}

const repeat = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

/** The bordered card used across the app. */
function CardBox({ className, children }: { className?: string; children?: ReactNode }) {
  return <div className={cn("rounded-xl border border-line bg-surface shadow-xs", className)}>{children}</div>;
}

/** Matches PageHeader. */
export function PageHeaderSkeleton({
  title = "14rem",
  description = true,
  actions = [],
}: {
  title?: string;
  /** true, a line length, or a number of lines for a long description. */
  description?: boolean | string | number;
  actions?: string[];
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        <Line className="text-2xl leading-tight sm:text-3xl" w={title} />
        {typeof description === "number" ? (
          <Lines count={description} className="mt-1.5 max-w-prose" last="15%" />
        ) : (
          description && <Line className="mt-1.5 max-w-prose" w={typeof description === "string" ? description : "22rem"} />
        )}
      </div>
      {actions.length > 0 && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {actions.map((w, i) => (
            <ButtonBone key={i} w={w} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Matches a "← Back" text link. */
function BackLink({ w = "6rem", className }: { w?: string; className?: string }) {
  return <Line className={cn("text-sm", className)} w={w} />;
}

/** Matches the filter chips on notes and decks. */
function Chips({ count = 5, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("-mx-1 flex gap-1.5 overflow-hidden px-1 pb-1", className)}>
      {repeat(count, (i) => (
        <Skeleton key={i} className="h-[30px] shrink-0 rounded-full" style={{ width: `${4.5 + ((i * 7) % 4)}rem` }} />
      ))}
    </div>
  );
}

/** Matches the segmented control (Saved, Profile). */
function Segmented({ count = 3, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("inline-flex rounded-lg bg-sunken p-0.5", className)}>
      {repeat(count, (i) => (
        <span key={i} className="block rounded-md px-3 py-1.5 text-sm">
          <span className="skeleton inline-block h-[0.75em] w-12 rounded-sm align-middle" />
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ cards */

/** NoteCard, FeedCard and the deck card share this shape: title, blurb, meta footer. */
export function ContentCardSkeleton({ kind = "note" }: { kind?: "note" | "deck" | "feed" }) {
  // Footers hold a badge (22px), not just a line of text, so they reserve its height.
  const footer = (
    <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-xs">
      <Skeleton className="h-[22px] w-20 rounded-md" />
      <Line className="flex-1 text-right" w="3.5rem" />
    </div>
  );
  if (kind === "deck") {
    return (
      <CardBox className="flex h-full flex-col p-4 pt-5">
        <Line className="text-read leading-snug" w="70%" />
        {footer}
        <Line className="mt-1 text-right text-xs" w="35%" />
        <Skeleton className="mt-4 h-9 rounded-lg" />
      </CardBox>
    );
  }
  if (kind === "feed") {
    // FeedCard: type badge and count, title, subject badge, then a ruled footer with author and counts.
    return (
      <CardBox className="flex h-full flex-col">
        <div className="flex flex-1 flex-col p-4">
          <Skeleton className="h-[22px] w-24 rounded-md" />
          <Line className="mt-3 text-read leading-snug" w="70%" />
          <Skeleton className="mt-3 h-[22px] w-20 rounded-md" />
        </div>
        <div className="mt-auto flex items-center gap-2 rounded-b-xl border-t border-line px-4 py-2.5 text-xs">
          <span className="skeleton h-6 w-6 shrink-0 rounded-full" />
          <Line className="flex-1" w="60%" />
          <Line w="4.5rem" />
        </div>
      </CardBox>
    );
  }
  return (
    <CardBox className="flex h-full flex-col p-4">
      <Line className="text-read leading-snug" w="75%" />
      <Line className="mt-1.5 text-sm" w="90%" />
      {footer}
    </CardBox>
  );
}

export function CardGridSkeleton({
  count = 6,
  kind = "note",
  className = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3",
}: {
  count?: number;
  kind?: "note" | "deck" | "feed";
  className?: string;
}) {
  return (
    <div className={className}>
      {repeat(count, (i) => (
        <ContentCardSkeleton key={i} kind={kind} />
      ))}
    </div>
  );
}

/** A divided list in a bordered box (dashboard "Continue studying", AI documents, recent items). */
function RowList({ rows = 3, meta = true, action, className }: { rows?: number; meta?: boolean; action?: boolean; className?: string }) {
  return (
    <div className={cn("divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-xs", className)}>
      {repeat(rows, (i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <Line w={`${70 - ((i * 13) % 30)}%`} />
            {meta && <Line className="mt-0.5 text-xs" w="40%" />}
          </div>
          {action && <ButtonBone size="sm" w="6.5rem" className="max-sm:hidden" />}
        </div>
      ))}
    </div>
  );
}

/** Matches the dashboard's SectionTitle (icon + h2, optional link on the right). */
function SectionTitleSkeleton({ w = "9rem", link = false, className = "mb-3" }: { w?: string; link?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <Line className="text-lg font-semibold" w={w} />
      {link && <Line className="text-sm" w="4.5rem" />}
    </div>
  );
}

/** Matches ColumnChart: legend, then plot of the given height, then x-axis labels. */
function ChartSkeleton({ height = 160, legend = true, bars = 7 }: { height?: number; legend?: boolean; bars?: number }) {
  return (
    <div>
      {legend && <Line className="mb-3 text-xs" w="10rem" />}
      <div className="flex items-end gap-2 pl-7" style={{ height }}>
        {repeat(bars, (i) => (
          <div key={i} className="flex h-full flex-1 items-end justify-center">
            <Skeleton className="w-full max-w-6 rounded-b-none" style={{ height: `${25 + ((i * 37) % 60)}%` } as CSSProperties} />
          </div>
        ))}
      </div>
      <Line className="mt-1.5 pl-7 text-2xs" w="100%" />
    </div>
  );
}

/** Matches StatStrip with four Stat cells. */
function StatStripSkeleton() {
  const cell =
    "border-line p-4 sm:p-5 [&:nth-child(odd)]:border-r lg:border-r lg:last:border-r-0 [&:nth-child(-n+2)]:border-b lg:[&:nth-child(-n+2)]:border-b-0";
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-surface shadow-xs lg:grid-cols-4">
      {repeat(4, (i) => (
        <div key={i} className={cell}>
          <Line className="text-sm" w="65%" />
          <Line className="mt-2 font-display text-3xl" w="3.5rem" />
          <Line className="mt-0.5 text-xs" w="55%" />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ pages */

export function DashboardSkeleton() {
  return (
    <LoadingShell label="Loading your dashboard">
      <div className="space-y-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <Line className="text-2xl leading-tight sm:text-3xl" w="15rem" />
            <Line className="mt-1.5 max-w-2xl" w="min(26rem, 100%)" />
          </div>
          <div className="flex flex-wrap gap-2 lg:shrink-0">
            <ButtonBone w="7.5rem" />
            <ButtonBone w="7.5rem" />
            <ButtonBone w="10.5rem" />
          </div>
        </div>

        <CardBox className="grid divide-y divide-line md:grid-cols-[1.3fr_1fr_1fr] md:divide-x md:divide-y-0">
          {repeat(3, (i) => (
            <div key={i} className="flex flex-col p-5 sm:p-6">
              <Line className="text-sm" w="7rem" />
              <Line className="mt-1 font-display text-3xl" w="6rem" />
              {i === 0 ? <Lines count={2} className="mt-1 text-sm" last="40%" /> : <Line className="mt-1 text-sm" w="80%" />}
              <div className="mt-auto pt-4">{i === 0 ? <ButtonBone w="8rem" /> : <Line className="text-sm" w="50%" />}</div>
            </div>
          ))}
        </CardBox>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section>
            <SectionTitleSkeleton w="10rem" link />
            <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
              {repeat(3, (i) => (
                <div key={i} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <Line w={`${60 - i * 10}%`} />
                    <Line className="mt-1 text-xs" w="40%" />
                    <Line className="mt-2.5 text-sm" w="30%" />
                  </div>
                  <ButtonBone size="sm" w="5.5rem" className="self-start sm:self-center" />
                </div>
              ))}
            </div>
          </section>
          <section>
            <SectionTitleSkeleton w="10rem" />
            <CardBox className="p-5">
              <Line className="text-sm" w="70%" />
              <div className="mt-3 space-y-1.5">
                {repeat(7, (i) => (
                  <div key={i} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3 text-sm">
                    <Line w="80%" />
                    <span className="h-2 rounded-full bg-sunken" />
                    <Line w="100%" />
                  </div>
                ))}
              </div>
            </CardBox>
          </section>
        </div>

        <div className="grid gap-8 lg:grid-cols-2">
          <section>
            <SectionTitleSkeleton w="8rem" link />
            <CardBox className="p-5">
              <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
                {repeat(3, (i) => (
                  <div key={i}>
                    <Line className="text-xs" w="80%" />
                    <Line className="mt-0.5" w="50%" />
                  </div>
                ))}
              </div>
              <ChartSkeleton height={120} />
            </CardBox>
          </section>
          <section>
            <SectionTitleSkeleton w="6rem" />
            <CardBox className="p-5">
              <Line className="text-2xl" w="9rem" />
              <Skeleton className="mt-3 h-3 rounded-full" />
              <div className="mt-4 space-y-2 text-sm">
                {repeat(3, (i) => (
                  <div key={i} className="flex items-center gap-2.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm bg-sunken" />
                    <Line className="flex-1" w={`${50 + ((i * 11) % 30)}%`} />
                  </div>
                ))}
              </div>
              <Lines count={2} className="mt-4 border-t border-line pt-3 text-sm" />
            </CardBox>
          </section>
        </div>

        <section>
          <SectionTitleSkeleton w="11rem" />
          <div className="grid gap-3 sm:grid-cols-2">
            {repeat(4, (i) => (
              <CardBox key={i} className="flex h-full gap-3 p-4">
                <span className="skeleton mt-0.5 h-4 w-4 shrink-0 rounded" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <Line w="55%" />
                  <Lines count={2} className="mt-1 text-sm" last="35%" />
                  <Line className="mt-auto pt-2 text-sm" w="9rem" />
                </div>
              </CardBox>
            ))}
          </div>
        </section>

        <div className="grid gap-8 lg:grid-cols-2">
          {repeat(2, (i) => (
            <section key={i}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <Line className="font-semibold" w="9rem" />
                <Line className="text-sm" w="4rem" />
              </div>
              <RowList rows={3} />
            </section>
          ))}
        </div>
      </div>
    </LoadingShell>
  );
}

/** Matches FolderNav. */
function FolderNavSkeleton() {
  const row = (w: string, key: number) => (
    <div key={key} className="flex min-h-9 items-center gap-2 rounded-lg px-2 py-1.5 text-sm">
      <span className="skeleton h-4 w-4 shrink-0 rounded" />
      <Line className="flex-1" w={w} />
    </div>
  );
  return (
    <div className="space-y-5 text-sm">
      <div className="space-y-0.5">{["60%", "50%", "70%", "40%"].map(row)}</div>
      <div>
        <div className="mb-1 flex min-h-8 items-center px-2">
          <Line className="text-xs" w="4rem" />
        </div>
        <div className="space-y-0.5">{["55%", "65%", "45%"].map(row)}</div>
      </div>
    </div>
  );
}

export function NotesSkeleton() {
  return (
    <LoadingShell label="Loading notes">
      <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="hidden lg:block">
          <FolderNavSkeleton />
        </div>
        <div className="min-w-0">
          <Skeleton className="mb-4 h-11 rounded-xl lg:hidden" />
          <PageHeaderSkeleton title="9rem" actions={["6.5rem", "7.5rem", "7.5rem"]} />
          <div className="mb-6 space-y-3">
            <Skeleton className="h-10 max-w-md rounded-lg" />
            <Chips />
          </div>
          <Line className="mb-3 text-lg" w="8rem" />
          <CardGridSkeleton kind="note" className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3" />
        </div>
      </div>
    </LoadingShell>
  );
}

export function DecksSkeleton() {
  return (
    <LoadingShell label="Loading decks">
      <PageHeaderSkeleton title="7rem" actions={["7.5rem"]} />
      <Chips className="mb-6" />
      <CardGridSkeleton kind="deck" />
    </LoadingShell>
  );
}

/** Saved materials and the Explore results share the feed card grid. */
export function SavedSkeleton() {
  return (
    <LoadingShell label="Loading saved materials">
      <PageHeaderSkeleton title="12rem" />
      <Segmented className="mb-6" />
      <CardGridSkeleton kind="feed" />
    </LoadingShell>
  );
}

export function ExploreSkeleton() {
  return (
    <LoadingShell label="Loading Explore">
      <PageHeaderSkeleton title="7rem" description="24rem" />
      <ExploreFiltersSkeleton />
      <Segmented className="mt-4" />
      <ExploreSectionsSkeleton sections={2} />
    </LoadingShell>
  );
}

/** The search box and filters on Explore. */
function ExploreFiltersSkeleton() {
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Skeleton className="h-10 flex-1 rounded-lg" />
        <ButtonBone w="5.5rem" />
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {repeat(3, (i) => (
          <Skeleton key={i} className="h-[42px] rounded-lg" />
        ))}
      </div>
      {/* "More filters" (collapsed). */}
      <Skeleton className="h-[34px] w-36 rounded-lg" />
    </div>
  );
}

function ExploreSectionsSkeleton({ sections }: { sections: number }) {
  return repeat(sections, (i) => (
    <section key={i} className="mt-12">
      <div className="mb-4 border-b border-line pb-3">
        <Line className="text-lg font-semibold" w="11rem" />
      </div>
      <CardGridSkeleton kind="feed" count={3} />
    </section>
  ));
}

/** Explore's results while a new search loads: the header and filters above stay on screen. */
export function ExploreResultsSkeleton({ sections = 1 }: { sections?: number }) {
  return (
    <LoadingShell label="Searching">
      <ExploreSectionsSkeleton sections={sections} />
    </LoadingShell>
  );
}

/** The owner's bar above a note or deck: Private / Public switch and counts. */
function VisibilityBarSkeleton() {
  return (
    <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <Skeleton className="h-9 w-44 rounded-lg" />
      <Line className="text-sm" w="5.5rem" />
    </div>
  );
}

/** A note being read: /notes/[id] and /n/[id]. */
export function NoteDetailSkeleton({ community = false }: { community?: boolean }) {
  return (
    <LoadingShell label="Loading note" className="mx-auto max-w-3xl">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <BackLink />
        <div className="flex flex-wrap gap-2">
          <ButtonBone w="2.5rem" />
          <ButtonBone w="5rem" />
        </div>
      </div>
      {!community && <VisibilityBarSkeleton />}
      <div className="border-b border-line pb-6">
        <div className="flex gap-2">
          <Skeleton className="h-[22px] w-16 rounded-full" />
          <Skeleton className="h-[22px] w-20 rounded-full" />
        </div>
        <Line className="mt-3 text-3xl tracking-tight sm:text-4xl" w="70%" />
        <Line className="mt-4 text-sm" w="16rem" />
        {!community && <Skeleton className="mt-6 h-[62px] rounded-xl" />}
      </div>
      <div className="space-y-5 py-8 text-read">
        <Lines count={4} />
        <Lines count={3} last="70%" />
        <Lines count={4} last="40%" />
      </div>
    </LoadingShell>
  );
}

/** A form field: label, control, optional hint (Field's space-y-1.5). */
function FieldBone({ h = "h-10", hint = false, label = "5rem" }: { h?: string; hint?: boolean; label?: string }) {
  return (
    <div className="space-y-1.5">
      <Line className="text-sm" w={label} />
      <Skeleton className={cn(h, "rounded-lg")} />
      {hint && <Line className="text-sm" w="75%" />}
    </div>
  );
}

/** Matches NoteEditor: title, Markdown editor, settings column. */
export function NoteEditorSkeleton() {
  return (
    <LoadingShell label="Loading editor">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <BackLink />
        <div className="flex items-center gap-3">
          <Line className="text-xs" w="5.5rem" />
          <ButtonBone size="sm" w="5rem" />
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0 space-y-4">
          <Line className="text-3xl tracking-tight" w="45%" />
          <CardBox className="overflow-hidden">
            {/* Formatting buttons, then the Write / Side by side / Preview switch; wraps like the real toolbar. */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/60 px-2 py-1.5">
              <div className="flex flex-wrap items-center gap-0.5">
                {repeat(15, (i) => (
                  <span key={i} className="flex h-8 w-8 items-center justify-center">
                    <span className="skeleton h-4 w-4 rounded" />
                  </span>
                ))}
              </div>
              <Skeleton className="h-9 w-[13rem] rounded-lg" />
            </div>
            <div className="min-h-[28rem] space-y-3 p-4 font-mono text-sm leading-relaxed">
              <Lines count={3} />
              <Lines count={2} last="35%" />
            </div>
            <div className="flex justify-between border-t border-line px-3 py-1.5 text-xs">
              <Line w="6rem" />
              <Line className="text-right" w="12rem" />
            </div>
          </CardBox>
          <div className="flex items-center gap-3">
            <ButtonBone size="sm" w="13rem" />
            <Line className="flex-1 text-xs" w="18rem" />
          </div>
        </div>
        <div className="space-y-5 lg:pt-14">
          <FieldBone label="3rem" />
          <FieldBone h="h-20" label="6rem" />
          <FieldBone hint label="4rem" />
          <FieldBone hint label="5rem" />
          <FieldBone label="2.5rem" />
          <div className="flex flex-col gap-2 border-t border-line pt-5">
            <ButtonBone w="100%" />
            <Line className="py-2.5 text-center text-sm" w="7rem" />
          </div>
        </div>
      </div>
    </LoadingShell>
  );
}

/** Matches StudyModeTabs. */
function ModeTabsSkeleton() {
  return (
    <div className="space-y-4">
      {[4, 5].map((n, g) => (
        <div key={g}>
          <Line className="mb-2 text-sm" w="12rem" />
          <div className={cn("grid grid-cols-2 gap-2", n === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3 lg:grid-cols-5")}>
            {repeat(n, (i) => (
              <CardBox key={i} className="px-3 py-2.5 text-sm shadow-none">
                <Line w="70%" />
                <Line className="mt-0.5 text-xs" w="90%" />
                <Line className="text-xs sm:hidden" w="45%" />
              </CardBox>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A deck: /decks/[id] and /d/[id]. */
export function DeckDetailSkeleton({ community = false }: { community?: boolean }) {
  return (
    <LoadingShell label="Loading deck">
      <BackLink className="mb-6" />
      {!community && <VisibilityBarSkeleton />}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex gap-2">
            <Skeleton className="h-[22px] w-20 rounded-full" />
          </div>
          <Line className="mt-2 text-2xl tracking-tight sm:text-3xl" w="55%" />
          <Line className="mt-1 text-sm" w="12rem" />
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <ButtonBone w="2.5rem" />
          <ButtonBone w="5rem" />
          <ButtonBone w="5.5rem" />
        </div>
      </div>
      <CardBox className="mt-6 px-4 py-3 shadow-none">
        <Line className="mb-2 text-sm" w="4rem" />
        <Skeleton className="h-2.5 rounded-full" />
        <Line className="mt-2 text-xs" w="70%" />
        <Line className="mt-1 text-xs sm:hidden" w="40%" />
      </CardBox>
      <div className="mt-6">
        <ModeTabsSkeleton />
      </div>
      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_16rem]">
        <div>
          <Line className="mb-3 text-lg" w="4rem" />
          <div className="space-y-2">
            {repeat(4, (i) => (
              <CardBox key={i} className="grid gap-2 p-4 sm:grid-cols-[2rem_1fr_1fr] sm:gap-4">
                <Line className="text-sm" w="1rem" />
                <Line w="85%" />
                <Line w="65%" />
              </CardBox>
            ))}
          </div>
        </div>
        <div>
          <Line className="mb-3 text-lg" w="9rem" />
          <Line className="text-sm" w="70%" />
        </div>
      </div>
    </LoadingShell>
  );
}

/** Matches DeckEditor: back link, deck details card, card list. */
export function DeckEditorSkeleton() {
  return (
    <LoadingShell label="Loading deck editor">
      <BackLink className="mb-6" />
      <CardBox className="p-5 sm:p-6">
        <Line className="text-lg" w="6rem" />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FieldBone label="2.5rem" />
          </div>
          <FieldBone label="4rem" />
          <FieldBone label="4.5rem" />
          <FieldBone label="2.5rem" />
          <div className="sm:col-span-2">
            <FieldBone label="5.5rem" />
          </div>
        </div>
      </CardBox>
      <div className="mt-8 mb-3">
        <Line className="text-lg" w="4rem" />
        <Line className="text-sm" w="16rem" />
      </div>
      <div className="space-y-3">
        {repeat(3, (i) => (
          <CardBox key={i}>
            <div className="flex h-[41px] items-center border-b border-line px-3">
              <Line className="text-sm" w="3.5rem" />
            </div>
            <div className="grid gap-3 p-3 sm:grid-cols-2">
              <FieldBone h="h-20" label="4rem" />
              <FieldBone h="h-20" label="3.5rem" />
            </div>
          </CardBox>
        ))}
      </div>
    </LoadingShell>
  );
}

/** Matches StudySession: header row, progress, the card, rating groups, previous/next. */
export function StudySkeleton() {
  return (
    <LoadingShell label="Loading cards">
      <div className="mb-5 flex items-center justify-between gap-3">
        <Line className="text-sm" w="10rem" />
        <div className="flex gap-1">
          {repeat(3, (i) => (
            <ButtonBone key={i} size="sm" w="" className="w-9 sm:w-20" />
          ))}
        </div>
      </div>
      <div className="mb-4">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <Line w="6rem" />
          <Line w="4rem" />
        </div>
        <Skeleton className="h-2 rounded-full" />
      </div>
      <Skeleton className="h-[min(24rem,56vh)] min-h-72 rounded-xl" />
      <div className="mt-5 grid grid-cols-2 gap-3">
        {repeat(2, (i) => (
          <CardBox key={i} className="p-2 shadow-none">
            <Line className="mb-1.5 text-center text-sm" w="55%" />
            <div className="grid grid-cols-2 gap-1.5">
              <Skeleton className="h-11 rounded-lg" />
              <Skeleton className="h-11 rounded-lg" />
            </div>
          </CardBox>
        ))}
      </div>
      <Line className="mt-2 text-center text-xs" w="16rem" />
      <div className="mt-6 flex items-center justify-between gap-3">
        <ButtonBone w="7rem" />
        <ButtonBone w="5.5rem" />
      </div>
    </LoadingShell>
  );
}

/** QuizHeader and QuizProgress: back link, mode label, buttons, then the count and meter. */
function QuizTopSkeleton({ buttons = 1 }: { buttons?: number }) {
  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-3">
        <Line className="text-sm" w="10rem" />
        <div className="flex gap-1">
          {repeat(buttons, (i) => (
            <ButtonBone key={i} size="sm" w="" className="w-9 sm:w-20" />
          ))}
        </div>
      </div>
      <div className="mb-5">
        <div className="mb-2 flex items-baseline justify-between text-sm">
          <Line w="7rem" />
          <Line w="4rem" />
        </div>
        <Skeleton className="h-2 rounded-full" />
      </div>
    </>
  );
}

/** Multiple choice, written answer, true or false: the prompt card, the answer area, Next. */
export function QuizSkeleton({ mode }: { mode: "choice" | "written" | "truefalse" }) {
  return (
    <LoadingShell label="Loading quiz">
      <QuizTopSkeleton />
      <CardBox className="overflow-hidden border-line-strong">
        <div className="flex h-14 items-center px-6 text-sm sm:px-8">
          <Line w="6rem" />
        </div>
        <div className="px-6 pb-6 sm:px-8">
          <Line className="text-xl leading-8 sm:text-2xl" w="70%" />
          {mode === "truefalse" && <Skeleton className="mt-3 h-12 rounded-lg" />}
        </div>
      </CardBox>
      <div className="mt-5">
        {mode === "choice" ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {repeat(4, (i) => (
              <Skeleton key={i} className="h-12 rounded-xl" />
            ))}
          </div>
        ) : mode === "truefalse" ? (
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-12 rounded-xl" />
            <Skeleton className="h-12 rounded-xl" />
          </div>
        ) : (
          <>
            <Line className="mb-1.5 text-sm" w="6rem" />
            <div className="flex gap-2">
              <Skeleton className="h-12 flex-1 rounded-lg" />
              <ButtonBone w="5rem" className="h-12" />
            </div>
            <Line className="mt-1.5 text-xs" w="14rem" />
          </>
        )}
      </div>
      <div className="mt-6 flex justify-end">
        <ButtonBone w="9rem" />
      </div>
    </LoadingShell>
  );
}

/** Matching: instructions, then two columns of tiles. */
export function MatchSkeleton() {
  return (
    <LoadingShell label="Loading matching">
      <QuizTopSkeleton />
      <Line className="mb-1 text-lg" w="17rem" />
      <Line className="mb-4 text-sm" w="min(24rem, 90%)" />
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {repeat(2, (c) => (
          <div key={c} className="space-y-2">
            {repeat(6, (i) => (
              <Skeleton key={i} className="h-14 rounded-xl" />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-6 flex justify-end">
        <ButtonBone w="6.5rem" />
      </div>
    </LoadingShell>
  );
}

/** Practice exam: title and note, then question fieldsets. */
export function ExamSkeleton() {
  return (
    <LoadingShell label="Loading practice exam">
      <QuizTopSkeleton buttons={0} />
      <div className="mb-6">
        <Line className="text-xl" w="10rem" />
        <Line className="mt-1 text-sm" w="min(32rem, 90%)" />
      </div>
      <div className="space-y-4">
        {repeat(3, (i) => (
          <CardBox key={i} className="p-4 shadow-none sm:p-5">
            <Line className="mb-1 text-xs" w="8rem" />
            <Line className="mb-3" w="60%" />
            <div className="grid gap-2 sm:grid-cols-2">
              {repeat(i === 1 ? 2 : 4, (j) => (
                <Skeleton key={j} className="h-12 rounded-xl" />
              ))}
            </div>
          </CardBox>
        ))}
      </div>
    </LoadingShell>
  );
}

/** Spaced review overview. */
export function ReviewSkeleton() {
  return (
    <LoadingShell label="Loading reviews">
      <div className="space-y-6">
        <PageHeaderSkeleton title="8rem" description={2} />
        <CardBox className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
            <div>
              <Line className="text-2xl" w="10rem" />
              <Line className="mt-1 text-sm" w="14rem" />
            </div>
          </div>
          <ButtonBone w="8.5rem" className="h-12" />
        </CardBox>
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <CardBox className="p-5">
            <Line className="text-base" w="9rem" />
            <Line className="mb-4 text-sm" w="15rem" />
            <ChartSkeleton />
          </CardBox>
          <div className="space-y-4">
            <CardBox className="p-5">
              <Line className="mb-3" w="6rem" />
              <div className="space-y-2 text-sm">
                {repeat(3, (i) => (
                  <Line key={i} w={`${70 - i * 12}%`} />
                ))}
              </div>
            </CardBox>
            {repeat(2, (i) => (
              <CardBox key={i} className="p-5 text-sm">
                <Line w="9rem" />
                <Lines count={2} className="mt-1" />
              </CardBox>
            ))}
          </div>
        </div>
      </div>
    </LoadingShell>
  );
}

export function AnalyticsSkeleton() {
  const chartCard = (k: number) => (
    <CardBox key={k} className="p-5">
      <Line className="text-base" w="8rem" />
      <Line className="mb-4 text-sm" w="14rem" />
      <ChartSkeleton bars={k ? 8 : 14} />
    </CardBox>
  );
  return (
    <LoadingShell label="Loading analytics">
      <div className="space-y-8">
        <PageHeaderSkeleton title="14rem" actions={["8.5rem"]} />
        <StatStripSkeleton />
        <CardBox className="p-5">
          <Line className="text-base" w="10rem" />
          <Line className="mt-3 text-sm" w="18rem" />
          <Skeleton className="mt-3 h-2 rounded-full" />
        </CardBox>
        <div className="grid gap-6 lg:grid-cols-2">{[0, 1].map(chartCard)}</div>
        <section>
          <Line className="mb-3 text-lg" w="10rem" />
          <div className="grid gap-3 sm:grid-cols-2">
            {repeat(2, (i) => (
              <CardBox key={i} className="p-4">
                <Line w="55%" />
                <Lines count={2} className="mt-1 text-sm" />
                <Line className="mt-3 text-sm" w="7rem" />
              </CardBox>
            ))}
          </div>
        </section>
        <div className="grid gap-6 lg:grid-cols-2">
          {repeat(2, (k) => (
            <CardBox key={k} className="p-5">
              <Line className="text-base" w="9rem" />
              <Line className="mb-4 text-sm" w="12rem" />
              <div className="space-y-2.5">
                {repeat(4, (i) => (
                  <div key={i} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3 text-sm">
                    <Line w="80%" />
                    <span className="h-2 rounded-full bg-sunken" />
                    <Line w="100%" />
                  </div>
                ))}
              </div>
            </CardBox>
          ))}
        </div>
      </div>
    </LoadingShell>
  );
}

/** AI Studio home. */
export function AiStudioSkeleton() {
  return (
    <LoadingShell label="Loading AI Studio">
      <PageHeaderSkeleton title="8rem" description={2} />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-8">
          <section>
            <Line className="mb-3 text-lg" w="11rem" />
            <Skeleton className="h-[228px] rounded-xl" />
          </section>
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <Line className="text-lg" w="9rem" />
              <Line className="text-sm" w="4rem" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {repeat(4, (i) => (
                <CardBox key={i} className="flex flex-col p-4">
                  <Line w="70%" />
                  <Line className="mb-3 text-xs" w="40%" />
                  <div className="flex gap-2">
                    <ButtonBone size="sm" w="6.5rem" />
                    <ButtonBone size="sm" w="6rem" />
                  </div>
                </CardBox>
              ))}
            </div>
          </section>
          <section>
            <Line className="mb-3 text-lg" w="10rem" />
            <RowList rows={2} action />
          </section>
        </div>
        <CardBox className="space-y-3 self-start p-5 text-sm">
          <Line w="10rem" />
          <Lines count={11} />
          <Line className="border-t border-line pt-3 text-xs" w="90%" />
        </CardBox>
      </div>
    </LoadingShell>
  );
}

/** Back link and title block shared by the generator and summarizer. */
function AiToolHeader({ title, lines = 1 }: { title: string; lines?: number }) {
  return (
    <>
      <BackLink className="mb-4" w="9rem" />
      <Line className="text-2xl tracking-tight" w={title} />
      {/* Wraps to one more line on phones. */}
      <div className="mt-1 mb-6 text-sm">
        <Lines count={lines} last="70%" />
        <Line className="sm:hidden" w="45%" />
      </div>
    </>
  );
}

/** Matches CardGenerator: settings column, then the preview. */
export function AiGenerateSkeleton() {
  return (
    <LoadingShell label="Loading the flashcard generator">
      <AiToolHeader title="14rem" />
      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-5">
          <CardBox className="p-5">
            <div className="space-y-5">
              {/* Cards and question type, side by side, with the type's hint. */}
              <div className="grid grid-cols-2 gap-3">
                <FieldBone label="3rem" />
                <FieldBone label="6.5rem" />
              </div>
              <Line className="-mt-3 text-xs" w="9rem" />
              {/* Difficulty and answer length: segmented controls with a hint. */}
              {["4.5rem", "6.5rem"].map((label) => (
                <div key={label}>
                  <Line className="mb-1.5 text-sm" w={label} />
                  <Skeleton className="h-9 w-full rounded-lg" />
                  <Line className="mt-1.5 text-xs" w="10rem" />
                </div>
              ))}
              <FieldBone label="5rem" />
              {/* Focus (collapsed). */}
              <Skeleton className="h-[42px] rounded-lg" />
              {/* Quality mode radios (hints wrap in this column). */}
              <div>
                <Line className="mb-1.5 text-sm" w="6rem" />
                <div className="grid gap-1.5">
                  {["h-[70px]", "h-[70px]", "h-[70px]"].map((h, i) => (
                    <Skeleton key={i} className={cn(h, "rounded-lg")} />
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-5 space-y-3">
              <ButtonBone w="100%" />
              <Lines count={2} className="text-xs" last="50%" />
              <Lines count={2} className="text-xs" />
            </div>
          </CardBox>
        </div>
        <div className="min-w-0 space-y-4">
          <Line className="text-lg" w="5rem" />
          <CardBox className="h-64 border-dashed shadow-none" />
        </div>
      </div>
    </LoadingShell>
  );
}

/** Matches Summarizer: page range and mode bar, then the summary. */
export function AiSummarizeSkeleton() {
  return (
    <LoadingShell label="Loading the summarizer">
      <AiToolHeader title="9rem" lines={2} />
      <CardBox className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex-1">
          <Line className="text-sm" w="9rem" />
          <Line className="text-sm" w="14rem" />
        </div>
        <div className="flex flex-col items-start gap-1 sm:items-end">
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-36 rounded-lg" />
            <ButtonBone w="8rem" />
          </div>
          <Line className="text-xs" w="10rem" />
        </div>
      </CardBox>
      {/* The privacy note under the bar; the summary itself only appears once it's run. */}
      <Lines count={2} className="mt-2 pl-5 text-xs" last="40%" />
    </LoadingShell>
  );
}

/** An uploaded document (its extracted pages) or a saved summary (narrower, one body). */
export function AiDocumentSkeleton({ kind = "document" }: { kind?: "document" | "summary" }) {
  const summary = kind === "summary";
  return (
    <LoadingShell label={summary ? "Loading summary" : "Loading document"} className={summary ? "mx-auto max-w-3xl" : undefined}>
      <BackLink className="mb-4" w="6.5rem" />
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          {summary && <Line className="mb-1 text-sm" w="8rem" />}
          <Line className="text-2xl tracking-tight" w="60%" />
          <Line className={cn("text-sm", summary ? "" : "mt-1.5")} w="14rem" />
        </div>
        <div className="flex shrink-0 gap-2">
          <ButtonBone w="11rem" />
          <ButtonBone w="7rem" />
        </div>
      </div>
      {summary ? (
        <CardBox className="space-y-4 p-5 text-read sm:p-6">
          <Lines count={4} />
          <Lines count={3} last="40%" />
          <Lines count={4} last="65%" />
        </CardBox>
      ) : (
        <>
          <Line className="mb-3 text-lg" w="8rem" />
          <div className="space-y-3">
            {repeat(2, (i) => (
              <CardBox key={i} className="p-4 sm:p-5">
                <Line className="mb-2 text-sm" w="4rem" />
                <Lines count={8} className="text-sm leading-relaxed" last="45%" />
              </CardBox>
            ))}
          </div>
        </>
      )}
    </LoadingShell>
  );
}

/** Matches ProfileHeader: avatar, name, joined date, actions, then six stat tiles. */
function ProfileHeaderSkeleton({ actions }: { actions: string[] }) {
  return (
    <div>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <Skeleton className="h-24 w-24 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1">
          <Line className="text-2xl tracking-tight" w="12rem" />
          <Line w="7rem" />
          <Line className="mt-2 text-sm" w="9rem" />
        </div>
        {actions.length > 0 && (
          <div className="flex shrink-0 flex-wrap gap-2">
            {actions.map((w, i) => (
              <ButtonBone key={i} w={w} />
            ))}
          </div>
        )}
      </div>
      <div className="mt-6 grid grid-cols-2 gap-2 min-[30rem]:grid-cols-4 lg:grid-cols-7">
        {repeat(7, (i) => (
          <CardBox key={i} className="px-3 py-3">
            <Line className="text-xl" w="1.5rem" />
            <Line className="mt-0.5 text-xs" w="70%" />
          </CardBox>
        ))}
      </div>
    </div>
  );
}

/** Your own profile, with the materials list. */
export function ProfileSkeleton() {
  return (
    <LoadingShell label="Loading profile">
      <ProfileHeaderSkeleton actions={["9rem", "8.5rem"]} />
      <div className="mt-10 mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Line className="font-medium" w="11rem" />
          <Line className="text-sm" w="min(24rem, 80vw)" />
        </div>
        <div className="flex gap-2">
          <Segmented count={2} />
          <ButtonBone size="sm" w="7.5rem" className="h-9" />
        </div>
      </div>
      <div className="space-y-2">
        {repeat(5, (i) => (
          <CardBox key={i} className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
            <div className="min-w-0 flex-1">
              <Line w={`${55 - ((i * 9) % 25)}%`} />
              <Line className="mt-1 text-xs" w="35%" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-[30px] w-36 rounded-lg" />
              <ButtonBone size="sm" w="4rem" />
            </div>
          </CardBox>
        ))}
      </div>
    </LoadingShell>
  );
}

/** Someone's public profile: header, tabs, their materials. */
export function PublicProfileSkeleton() {
  return (
    <LoadingShell label="Loading profile">
      <ProfileHeaderSkeleton actions={["11.5rem"]} />
      <div className="mt-8 mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <div className="flex gap-1">
          {repeat(2, (i) => (
            <span key={i} className="px-3 py-2 text-sm">
              <span className="skeleton inline-block h-[0.75em] w-16 rounded-sm align-middle" />
            </span>
          ))}
        </div>
        <div className="mb-2 flex gap-3 text-sm">
          {repeat(3, (i) => (
            <span key={i} className="skeleton inline-block h-[0.75em] w-14 rounded-sm align-middle" />
          ))}
        </div>
      </div>
      <CardGridSkeleton kind="feed" count={6} />
    </LoadingShell>
  );
}

/** Matches the settings page: picture, profile and password forms, then three setting rows. */
export function SettingsSkeleton() {
  const heading = (w: string, d: string) => (
    <>
      <Line className="font-medium" w={w} />
      <Line className="text-sm" w={d} />
    </>
  );
  return (
    <LoadingShell label="Loading settings" className="max-w-2xl">
      <PageHeaderSkeleton title="7rem" description="12rem" />
      <div className="space-y-6">
        <CardBox className="p-5 sm:p-6">
          {heading("8rem", "15rem")}
          <div className="mt-4 flex items-center gap-4">
            <Skeleton className="h-20 w-20 shrink-0 rounded-full" />
            <ButtonBone w="9.5rem" />
          </div>
        </CardBox>
        <CardBox className="p-5 sm:p-6">
          {heading("4rem", "20rem")}
          <div className="mt-5 space-y-4">
            <FieldBone label="3rem" />
            <FieldBone label="5rem" hint />
            <FieldBone label="3rem" hint />
            <FieldBone label="2rem" h="h-20" hint />
          </div>
        </CardBox>
        <CardBox className="p-5 sm:p-6">
          {heading("5rem", "10rem")}
          <div className="mt-5 space-y-4">
            <FieldBone label="8rem" />
            <div className="grid gap-4 sm:grid-cols-2">
              <FieldBone label="7rem" />
              <FieldBone label="9rem" />
            </div>
          </div>
        </CardBox>
        {repeat(3, (i) => (
          <CardBox key={i} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>{heading("6rem", "14rem")}</div>
            <ButtonBone w="8rem" />
          </CardBox>
        ))}
      </div>
    </LoadingShell>
  );
}

/** A fallback for routes without their own skeleton: page header and a card grid. */
export function ListPageSkeleton() {
  return (
    <LoadingShell>
      <PageHeaderSkeleton actions={["7.5rem"]} />
      <CardGridSkeleton />
    </LoadingShell>
  );
}
