import type { Metadata } from "next";
import Link from "next/link";
import { BookOpenText, Plus, Search } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getNoteSubjects } from "@/lib/notes";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { NoteCard, type NoteSummary } from "@/components/notes/note-card";
import { cn, pluralize } from "@/lib/utils";
import { Prisma } from "@prisma/client";

export const metadata: Metadata = { title: "Notes" };

type Search = { subject?: string; q?: string; tag?: string };

/** Most notes a single list shows; search or a subject filter narrows larger libraries. */
const NOTES_LIMIT = 300;

export default async function NotesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const { subject, q, tag } = await searchParams;
  const query = q?.trim().slice(0, 100);

  const where: Prisma.NoteWhereInput = {
    userId: user.id,
    ...(subject !== undefined ? { subject } : {}),
    ...(tag ? { tags: { some: { tag: { name: tag } } } } : {}),
    ...(query
      ? {
          OR: [
            { title: { contains: query } },
            { description: { contains: query } },
            { content: { contains: query } },
          ],
        }
      : {}),
  };

  const [rows, subjects, total] = await Promise.all([
    db.note.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      include: { tags: { include: { tag: true } } },
      omit: { content: true },
      take: NOTES_LIMIT,
    }),
    getNoteSubjects(user.id),
    db.note.count({ where: { userId: user.id } }),
  ]);

  const notes: NoteSummary[] = rows.map((n) => ({ ...n, tags: n.tags.map((t) => t.tag.name) }));
  const filtering = subject !== undefined || !!query || !!tag;

  const hrefWith = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    const merged = { subject, q, tag, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== null) p.set(k, v);
    const s = p.toString();
    return s ? `/notes?${s}` : "/notes";
  };

  // Group by subject when browsing everything.
  const groups = new Map<string, NoteSummary[]>();
  for (const n of notes) {
    const key = n.subject || "";
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  const grouped = [...groups.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));

  return (
    <>
      <PageHeader
        title="Notes"
        description={total ? `${pluralize(total, "note")} across ${pluralize(subjects.filter((s) => s.subject).length, "subject")}` : undefined}
        actions={
          <ButtonLink href="/notes/new">
            <Plus className="h-4 w-4" aria-hidden /> New note
          </ButtonLink>
        }
      />

      {total === 0 ? (
        <EmptyState
          icon={<BookOpenText className="h-5 w-5" />}
          title="No notes yet"
          description="Write your first note. Drafts save automatically while you type."
          action={<ButtonLink href="/notes/new"><Plus className="h-4 w-4" aria-hidden /> Create a note</ButtonLink>}
        />
      ) : (
        <>
          <div className="mb-6 space-y-3">
            <form action="/notes" className="relative max-w-md" role="search">
              {subject !== undefined && <input type="hidden" name="subject" value={subject} />}
              {tag && <input type="hidden" name="tag" value={tag} />}
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <label htmlFor="note-search" className="sr-only">Search notes</label>
              <input
                id="note-search"
                name="q"
                type="search"
                defaultValue={query}
                placeholder="Search notes…"
                className="h-10 w-full rounded-lg border border-faint bg-surface pr-3 pl-9 text-base text-ink placeholder:text-faint outline-none transition-[border-color,box-shadow] hover:border-muted focus:border-accent focus:ring-3 focus:ring-accent/20 sm:text-sm"
              />
            </form>
            <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Filter by subject">
              <FilterChip href={hrefWith({ subject: undefined })} active={subject === undefined}>
                All <span className="text-muted">{total}</span>
              </FilterChip>
              {subjects.map((s) => (
                <FilterChip key={s.subject} href={hrefWith({ subject: s.subject })} active={subject === s.subject}>
                  {s.subject || "No subject"} <span className="text-muted">{s.count}</span>
                </FilterChip>
              ))}
            </nav>
            {tag && (
              <p className="text-sm text-muted">
                Showing notes tagged <span className="font-medium text-ink">#{tag}</span>.{" "}
                <Link href={hrefWith({ tag: undefined })} className="font-medium text-accent hover:underline">Show all notes</Link>
              </p>
            )}
          </div>

          {notes.length === NOTES_LIMIT && (
            <p className="mb-4 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-muted" role="status">
              Showing your {NOTES_LIMIT} most recently updated notes. Search or pick a subject to find older ones.
            </p>
          )}
          {notes.length === 0 ? (
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No matching notes"
              description="Try a different search or subject."
              action={<ButtonLink href="/notes" variant="secondary">Clear filters</ButtonLink>}
            />
          ) : filtering ? (
            <NoteGrid notes={notes} />
          ) : (
            <div className="space-y-10">
              {grouped.map(([name, list]) => (
                <section key={name || "__none"} aria-labelledby={`subject-${name || "none"}`}>
                  <h2 id={`subject-${name || "none"}`} className="mb-3 text-lg font-semibold text-ink">
                    {name || "No subject"} <span className="ml-1 text-base font-normal text-muted tabular-nums">{list.length}</span>
                  </h2>
                  <NoteGrid notes={list} />
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

function NoteGrid({ notes }: { notes: NoteSummary[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {notes.map((n) => (
        <NoteCard key={n.id} note={n} />
      ))}
    </div>
  );
}

function FilterChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm whitespace-nowrap transition-colors",
        active ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface text-ink-soft hover:border-line-strong",
      )}
    >
      {children}
    </Link>
  );
}
