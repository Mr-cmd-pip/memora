import { Skeleton } from "./card";

/** Loading placeholders shaped like the pages they stand in for, so content doesn't jump. */

function Shell({ children, label = "Loading" }: { children: React.ReactNode; label?: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}

export function HeaderSkeleton({ action = true }: { action?: boolean }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <Skeleton className="h-8 w-52" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full" />
      </div>
      {action && <Skeleton className="h-10 w-32" />}
    </div>
  );
}

export function GridSkeleton({ count = 6, height = "h-36" }: { count?: number; height?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className={`${height} rounded-xl`} />
      ))}
    </div>
  );
}

export function ListPageSkeleton() {
  return (
    <Shell>
      <HeaderSkeleton />
      <Skeleton className="mb-3 h-10 w-full max-w-md" />
      <div className="mb-6 flex gap-2">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-8 w-20 rounded-full" />)}
      </div>
      <GridSkeleton />
    </Shell>
  );
}

export function StatsPageSkeleton({ tiles = 4, charts = 2 }: { tiles?: number; charts?: number }) {
  return (
    <Shell>
      <HeaderSkeleton action={false} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: tiles }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {Array.from({ length: charts }, (_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}
      </div>
      <Skeleton className="mt-6 h-48 rounded-xl" />
    </Shell>
  );
}

export function DetailSkeleton() {
  return (
    <Shell>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-4 h-9 w-2/3" />
      <Skeleton className="mt-3 h-4 w-1/2" />
      <div className="mt-4 flex gap-2">
        {Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-9 w-28" />)}
      </div>
      <div className="mt-8 space-y-3">
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
      </div>
    </Shell>
  );
}

export function StudySkeleton() {
  return (
    <Shell label="Loading cards">
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-5 w-16" />
      </div>
      <Skeleton className="mt-3 h-1.5 w-full rounded-full" />
      <Skeleton className="mt-6 h-[min(22rem,55vh)] min-h-64 rounded-2xl" />
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Skeleton className="h-20 rounded-xl" />
        <Skeleton className="h-20 rounded-xl" />
      </div>
    </Shell>
  );
}

export function FormSkeleton() {
  return (
    <Shell>
      <HeaderSkeleton action={false} />
      <div className="space-y-5 rounded-xl border border-line bg-surface p-6">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-2 h-10 w-full" />
          </div>
        ))}
        <Skeleton className="h-40 w-full" />
      </div>
    </Shell>
  );
}
