import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { Compass, Flame, Search, Sparkles } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { exploreFacets, MAX_PAGE, recommended, searchExplore, SORTS, trending, type ItemType, type Sort } from "@/lib/explore";
import { CATEGORIES } from "@/lib/validation";
import { FeedGrid } from "@/components/community/feed-card";
import { ExploreMore } from "@/components/community/explore-more";
import { AutoSubmitSelect } from "@/components/community/auto-submit-select";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { SegmentedNav } from "@/components/ui/segmented";
import { ExploreResultsSkeleton } from "@/components/ui/skeletons";
import { SearchButton, SearchIcon } from "@/components/ui/search-status";
import { cn, pluralize } from "@/lib/utils";

export const metadata: Metadata = { title: "Explore" };

type Params = { q?: string; type?: string; subject?: string; category?: string; tag?: string; sort?: string; page?: string };

const TYPES: { value: ItemType; label: string }[] = [
  { value: "all", label: "All" },
  { value: "notes", label: "Notes" },
  { value: "decks", label: "Flashcards" },
];

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();

  const type: ItemType = sp.type === "notes" || sp.type === "decks" ? sp.type : "all";
  const sort: Sort = sp.sort && sp.sort in SORTS ? (sp.sort as Sort) : "recent";
  const page = Math.min(Math.max(Number.parseInt(sp.page ?? "1", 10) || 1, 1), MAX_PAGE);
  const category = sp.category && (CATEGORIES as readonly string[]).includes(sp.category) ? sp.category : undefined;
  const q = sp.q?.trim() || undefined;
  const filtering = !!(q || sp.subject || category || sp.tag || type !== "all" || sort !== "recent");

  // Only the filter options are awaited here, so the header and search form show at once
  // and stay put during a new search; the results stream in below.
  const facets = await exploreFacets();

  const current = { q, type, subject: sp.subject, category, tag: sp.tag, sort };
  const href = (patch: Partial<Record<keyof typeof current | "page", string | undefined>>) => {
    const p = new URLSearchParams();
    const merged = { ...current, ...patch } as Record<string, string | undefined>;
    for (const [k, v] of Object.entries(merged)) {
      if (!v || (k === "type" && v === "all") || (k === "sort" && v === "recent") || (k === "page" && v === "1")) continue;
      p.set(k, v);
    }
    const s = p.toString();
    return s ? `/explore?${s}` : "/explore";
  };

  return (
    <>
      <PageHeader
        title="Explore"
        description="Discover notes and flashcard decks shared by the community."
      />

      {/* Search + filters: a GET form (works without JavaScript, URLs are shareable) that navigates in place with JavaScript */}
      <Form action="/explore" role="search" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <SearchIcon />
            <label htmlFor="explore-q" className="sr-only">Search</label>
            <input
              id="explore-q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Search titles, subjects, tags, card text…"
              className={cn(inputClass, "h-10 pl-9")}
            />
          </div>
          <SearchButton />
        </div>
        {type !== "all" && <input type="hidden" name="type" value={type} />}
        {sp.tag && <input type="hidden" name="tag" value={sp.tag} />}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <FilterSelect name="subject" label="Subject" value={sp.subject} options={facets.subjects} />
          <FilterSelect name="category" label="Category" value={category} options={[...CATEGORIES]} />
          <FilterSelect
            name="sort"
            label="Sort by"
            value={sort}
            options={Object.keys(SORTS)}
            labels={SORTS}
            noEmpty
          />
        </div>
      </Form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <SegmentedNav
          label="Content type"
          items={TYPES.map((t) => ({ href: href({ type: t.value, page: undefined }), label: t.label, current: type === t.value }))}
        />
        {filtering && (
          <Link href="/explore" className="text-sm text-accent hover:underline">
            Clear all filters
          </Link>
        )}
      </div>

      {facets.tags.length > 0 && (
        <div className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Popular tags">
          {facets.tags.map((t) => (
            <Link
              key={t}
              href={href({ tag: sp.tag === t ? undefined : t, page: undefined })}
              aria-current={sp.tag === t ? "true" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-sm whitespace-nowrap",
                sp.tag === t ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface text-ink-soft hover:border-line-strong",
              )}
            >
              #{t}
            </Link>
          ))}
        </div>
      )}

      {/* Keyed on the query: a new search shows the results skeleton in place of the old results. */}
      <Suspense key={href({})} fallback={<ExploreResultsSkeleton sections={filtering ? 1 : user ? 3 : 2} />}>
        <ExploreResults
          user={user}
          filtering={filtering}
          page={page}
          query={{ q, type, subject: sp.subject || undefined, category, tag: sp.tag || undefined, sort }}
          baseHref={href({})}
        />
      </Suspense>
    </>
  );
}

type Query = { q?: string; type: ItemType; subject?: string; category?: string; tag?: string; sort: Sort };

async function ExploreResults({
  user,
  filtering,
  page,
  query,
  baseHref,
}: {
  user: Awaited<ReturnType<typeof getCurrentUser>>;
  filtering: boolean;
  page: number;
  query: Query;
  baseHref: string;
}) {
  const [results, hot, recs] = await Promise.all([
    searchExplore({ ...query, page }),
    filtering ? Promise.resolve([]) : trending(6),
    filtering || !user ? Promise.resolve(null) : recommended(user.id, 6),
  ]);
  return (
    <>
      {recs && recs.items.length > 0 && (
        <Section icon={Sparkles} title={recs.personalized ? "Recommended for you" : "Popular picks"}>
          <FeedGrid items={recs.items} />
        </Section>
      )}

      {hot.length > 0 && (
        <Section icon={Flame} title="Trending this week">
          <FeedGrid items={hot} />
        </Section>
      )}

      <Section
        icon={Compass}
        title={filtering ? `${pluralize(results.total, "result")}` : "Latest from the community"}
      >
        {results.items.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title={filtering ? "Nothing matches those filters" : "Nothing published yet"}
            description={
              filtering
                ? "Try a different search, or clear some filters."
                : "Be the first: publish a note or deck from your library."
            }
            action={
              filtering ? (
                <ButtonLink href="/explore" variant="secondary">Clear filters</ButtonLink>
              ) : user ? (
                <ButtonLink href="/notes">Go to my notes</ButtonLink>
              ) : undefined
            }
          />
        ) : (
          <>
            <FeedGrid items={results.items} />
            <ExploreMore
              // A new search starts a fresh list.
              key={baseHref}
              query={query}
              page={page}
              hasMore={results.hasMore}
              seen={results.items.map((i) => `${i.kind}:${i.id}`)}
              baseHref={baseHref}
            />
          </>
        )}
      </Section>
    </>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 flex items-center gap-2 font-medium">
        <Icon className="h-4 w-4 text-accent" aria-hidden /> {title}
      </h2>
      {children}
    </section>
  );
}

function FilterSelect({
  name,
  label,
  value,
  options,
  labels,
  noEmpty,
}: {
  name: string;
  label: string;
  value?: string;
  options: string[];
  labels?: Record<string, string>;
  noEmpty?: boolean;
}) {
  const id = `explore-${name}`;
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-surface pl-3 shadow-xs focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
      <label htmlFor={id} className="shrink-0 text-xs font-medium text-muted">
        {label}
      </label>
      <AutoSubmitSelect
        id={id}
        name={name}
        defaultValue={value ?? ""}
        className="h-10 min-w-0 flex-1 bg-transparent pr-2 text-sm outline-none"
      >
        {!noEmpty && <option value="">Any</option>}
        {options.map((o) => (
          <option key={o} value={o}>
            {labels?.[o] ?? o}
          </option>
        ))}
      </AutoSubmitSelect>
    </div>
  );
}
