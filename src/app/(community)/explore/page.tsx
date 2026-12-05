import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { Compass, Flame, Search, SlidersHorizontal, Sparkles, Star, Tag, X } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import {
  communityTotals,
  exploreFacets,
  featured,
  MAX_PAGE,
  PERIODS,
  popularSubjects,
  recommended,
  searchExplore,
  SORTS,
  topRated,
  trending,
  withSaved,
  type ExploreFilters,
  type ItemType,
  type Period,
  type Sort,
} from "@/lib/explore";
import { MIN_RATING_FILTERS } from "@/lib/ratings";
import { CATEGORIES } from "@/lib/validation";
import { FeedGrid, type Viewer } from "@/components/community/feed-card";
import { ExploreMore } from "@/components/community/explore-more";
import { AutoSubmitSelect } from "@/components/community/auto-submit-select";
import { SearchSuggest } from "@/components/community/search-suggest";
import { CommunityEmpty } from "@/components/community/community-empty";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { SegmentedNav } from "@/components/ui/segmented";
import { ExploreResultsSkeleton } from "@/components/ui/skeletons";
import { SearchButton, SearchIcon } from "@/components/ui/search-status";
import { cn, pluralize } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Explore",
  description: "Discover notes and flashcard decks shared by the community.",
};

type Params = {
  q?: string;
  type?: string;
  subject?: string;
  category?: string;
  tag?: string;
  author?: string;
  period?: string;
  rating?: string;
  sort?: string;
  page?: string;
};

const TYPES: { value: ItemType; label: string }[] = [
  { value: "all", label: "All" },
  { value: "notes", label: "Notes" },
  { value: "decks", label: "Flashcards" },
];

/** Read and validate the URL's filters; anything unknown is ignored. */
function parse(sp: Params): ExploreFilters {
  const rating = Number(sp.rating);
  return {
    q: sp.q?.trim().slice(0, 100) || undefined,
    type: sp.type === "notes" || sp.type === "decks" ? sp.type : "all",
    subject: sp.subject?.trim().slice(0, 80) || undefined,
    category: sp.category && (CATEGORIES as readonly string[]).includes(sp.category) ? sp.category : undefined,
    tag: sp.tag?.trim().slice(0, 40) || undefined,
    author: sp.author?.trim().replace(/^@/, "").toLowerCase().slice(0, 40) || undefined,
    period: sp.period && sp.period in PERIODS ? (sp.period as Period) : undefined,
    minRating: (MIN_RATING_FILTERS as readonly number[]).includes(rating) ? rating : undefined,
    sort: sp.sort && sp.sort in SORTS ? (sp.sort as Sort) : "recent",
  };
}

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const f = parse(sp);
  const page = Math.min(Math.max(Number.parseInt(sp.page ?? "1", 10) || 1, 1), MAX_PAGE);
  const advanced = !!(f.period || f.minRating || f.author);
  const filtering = !!(f.q || f.subject || f.category || f.tag || advanced || f.type !== "all" || f.sort !== "recent");

  // Only the filter options are awaited here, so the header and search form show at once
  // and stay put during a new search; the results stream in below.
  const facets = await exploreFacets();

  const current: Record<string, string | undefined> = {
    q: f.q,
    type: f.type,
    subject: f.subject,
    category: f.category,
    tag: f.tag,
    author: f.author,
    period: f.period,
    rating: f.minRating ? String(f.minRating) : undefined,
    sort: f.sort,
  };
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...current, ...patch })) {
      if (!v || (k === "type" && v === "all") || (k === "sort" && v === "recent") || (k === "page" && v === "1")) continue;
      p.set(k, v);
    }
    const s = p.toString();
    return s ? `/explore?${s}` : "/explore";
  };
  const viewer: Viewer = user ? { id: user.id } : null;

  return (
    <>
      <PageHeader title="Explore" description="Discover notes and flashcard decks shared by the community." />

      {/* Search + filters: a GET form (works without JavaScript, URLs are shareable) that navigates in place with JavaScript */}
      {/* Links within Explore (chips, suggestions, Clear) change the URL without reloading, so
          each uncontrolled field is keyed on its value: it remounts showing the new one. */}
      <Form action="/explore" role="search" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <SearchSuggest key={f.q ?? ""} name="q" icon={<SearchIcon />} defaultValue={f.q} placeholder="Search titles, subjects, tags, creators, card text…" />
          </div>
          <SearchButton />
        </div>
        {f.type !== "all" && <input type="hidden" name="type" value={f.type} />}
        {f.tag && <input type="hidden" name="tag" value={f.tag} />}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <FilterSelect name="subject" label="Subject" value={f.subject} options={facets.subjects} />
          <FilterSelect name="category" label="Category" value={f.category} options={[...CATEGORIES]} />
          <FilterSelect name="sort" label="Sort by" value={f.sort} options={Object.keys(SORTS)} labels={SORTS} noEmpty />
        </div>
        <details className="group open:rounded-lg open:border open:border-line open:bg-surface" open={advanced || undefined}>
          <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-ink-soft hover:bg-sunken group-open:w-full group-open:px-3 group-open:py-2 [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="h-4 w-4" aria-hidden /> More filters
            {advanced && (
              <span className="rounded-full bg-accent-soft px-2 text-xs text-accent">
                {[f.period, f.minRating, f.author].filter(Boolean).length} on
              </span>
            )}
          </summary>
          <div className="grid grid-cols-1 gap-2 border-t border-line p-3 sm:grid-cols-3">
            <FilterSelect name="period" label="Published" value={f.period} options={Object.keys(PERIODS)} labels={PERIODS} emptyLabel="Any time" />
            <FilterSelect
              name="rating"
              label="Rating"
              value={f.minRating ? String(f.minRating) : undefined}
              options={MIN_RATING_FILTERS.map(String)}
              labels={Object.fromEntries(MIN_RATING_FILTERS.map((n) => [String(n), `${n}★ and up`]))}
              emptyLabel="Any rating"
            />
            <div className="flex items-center gap-2 rounded-lg border border-line bg-surface pl-3 shadow-xs focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
              <label htmlFor="explore-author" className="shrink-0 text-xs font-medium text-muted">
                Creator
              </label>
              <input
                key={f.author ?? ""}
                id="explore-author"
                name="author"
                defaultValue={f.author}
                placeholder="username"
                autoComplete="off"
                spellCheck={false}
                maxLength={40}
                className="h-10 min-w-0 flex-1 bg-transparent pr-2 text-sm outline-none"
              />
            </div>
          </div>
        </details>
      </Form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <SegmentedNav
          label="Content type"
          items={TYPES.map((t) => ({ href: href({ type: t.value, page: undefined }), label: t.label, current: f.type === t.value }))}
        />
        {filtering && (
          <Link href="/explore" className="text-sm text-accent hover:underline">
            Clear all filters
          </Link>
        )}
      </div>

      {(f.author || f.tag) && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Active filters">
          {f.author && <FilterChip label={`By @${f.author}`} href={href({ author: undefined, page: undefined })} />}
          {f.tag && <FilterChip label={`#${f.tag}`} href={href({ tag: undefined, page: undefined })} />}
        </ul>
      )}

      {facets.tags.length > 0 && (
        <div className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Popular tags">
          {facets.tags.map((t) => (
            <Link
              key={t}
              href={href({ tag: f.tag === t ? undefined : t, page: undefined })}
              aria-current={f.tag === t ? "true" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-sm whitespace-nowrap",
                f.tag === t ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface text-ink-soft hover:border-line-strong",
              )}
            >
              #{t}
            </Link>
          ))}
        </div>
      )}

      {/* Keyed on the query: a new search shows the results skeleton in place of the old results. */}
      <Suspense key={href({})} fallback={<ExploreResultsSkeleton sections={filtering ? 1 : user ? 3 : 2} />}>
        <ExploreResults user={user} viewer={viewer} filtering={filtering} page={page} filters={f} baseHref={href({})} />
      </Suspense>
    </>
  );
}

async function ExploreResults({
  user,
  viewer,
  filtering,
  page,
  filters,
  baseHref,
}: {
  user: Awaited<ReturnType<typeof getCurrentUser>>;
  viewer: Viewer;
  filtering: boolean;
  page: number;
  filters: ExploreFilters;
  baseHref: string;
}) {
  // Nothing published at all: one honest empty state instead of a row of empty sections.
  if (!filtering && (await communityTotals()).total === 0) return <CommunityEmpty user={user} />;

  const [results, picks, recs, hot, subjects, rated] = await Promise.all([
    searchExplore({ ...filters, page }),
    filtering ? [] : featured(6),
    filtering || !user ? null : recommended(user.id, 6),
    filtering ? [] : trending(6),
    filtering ? [] : popularSubjects(12),
    filtering ? [] : topRated(6),
  ]);
  const mark = <T extends Parameters<typeof withSaved>[0]>(items: T) => withSaved(items, user?.id);
  const [items, picksS, recsS, hotS, ratedS] = await Promise.all([mark(results.items), mark(picks), mark(recs?.items ?? []), mark(hot), mark(rated)]);

  return (
    <>
      {picksS.length > 0 && (
        <Section icon={Sparkles} title="Featured" hint="Picked by the moderators.">
          <FeedGrid items={picksS} viewer={viewer} />
        </Section>
      )}

      {recs && recsS.length > 0 && (
        <Section icon={Sparkles} title={recs.personalized ? "Recommended for you" : "Popular picks"}>
          <FeedGrid items={recsS} viewer={viewer} />
        </Section>
      )}

      {hotS.length > 0 && (
        <Section icon={Flame} title="Trending this week" hint="Most studied, saved, rated and viewed in the last 7 days.">
          <FeedGrid items={hotS} viewer={viewer} />
        </Section>
      )}

      {subjects.length > 0 && (
        <Section icon={Tag} title="Popular subjects">
          <ul className="flex flex-wrap gap-2">
            {subjects.map((s) => (
              <li key={s.subject}>
                <Link
                  href={`/explore?subject=${encodeURIComponent(s.subject)}`}
                  className="flex min-w-36 flex-col gap-0.5 rounded-xl border border-line bg-surface px-4 py-3 shadow-xs hover:border-accent hover:text-accent"
                >
                  <span className="font-semibold">{s.subject}</span>
                  <span className="text-xs text-muted tabular-nums">
                    {[s.decks && pluralize(s.decks, "deck"), s.notes && pluralize(s.notes, "note")].filter(Boolean).join(" · ")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {ratedS.length > 0 && (
        <Section icon={Star} title="Top rated" hint="Rated by at least three learners.">
          <FeedGrid items={ratedS} viewer={viewer} />
        </Section>
      )}

      <Section icon={Compass} title={filtering ? `${pluralize(results.total, "result")}` : "Recently published"}>
        {items.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title="Nothing matches those filters"
            description={
              filters.author
                ? `@${filters.author} hasn't published anything that matches. Check the username, or clear some filters.`
                : "Try a different search, or clear some filters."
            }
            action={
              <ButtonLink href="/explore" variant="secondary">
                Clear filters
              </ButtonLink>
            }
          />
        ) : (
          <>
            <FeedGrid items={items} viewer={viewer} />
            <ExploreMore
              // A new search starts a fresh list.
              key={baseHref}
              query={filters}
              page={page}
              hasMore={results.hasMore}
              seen={items.map((i) => `${i.kind}:${i.id}`)}
              baseHref={baseHref}
              viewer={viewer}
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
  hint,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-12">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line pb-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight text-ink">
          <Icon className="h-4 w-4 text-accent" aria-hidden /> {title}
        </h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function FilterChip({ label, href }: { label: string; href: string }) {
  return (
    <li>
      <Link
        href={href}
        className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent hover:bg-accent-soft/70"
        aria-label={`Remove filter: ${label}`}
      >
        {label} <X className="h-3.5 w-3.5" aria-hidden />
      </Link>
    </li>
  );
}

function FilterSelect({
  name,
  label,
  value,
  options,
  labels,
  noEmpty,
  emptyLabel = "Any",
}: {
  name: string;
  label: string;
  value?: string;
  options: string[];
  labels?: Record<string, string>;
  noEmpty?: boolean;
  emptyLabel?: string;
}) {
  const id = `explore-${name}`;
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-surface pl-3 shadow-xs focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
      <label htmlFor={id} className="shrink-0 text-xs font-medium text-muted">
        {label}
      </label>
      <AutoSubmitSelect key={value ?? ""} id={id} name={name} defaultValue={value ?? ""} className="h-10 min-w-0 flex-1 bg-transparent pr-2 text-sm outline-none">
        {!noEmpty && <option value="">{emptyLabel}</option>}
        {options.map((o) => (
          <option key={o} value={o}>
            {labels?.[o] ?? o}
          </option>
        ))}
      </AutoSubmitSelect>
    </div>
  );
}
