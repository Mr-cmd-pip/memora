import type { Metadata } from "next";
import Link from "next/link";
import Form from "next/form";
import type { ReactNode } from "react";
import { SearchIcon } from "@/components/ui/search-status";
import { ScanLine, BookOpenText, ChevronRight, Download, Folder, Plus, Search, Star, Trash2 } from "lucide-react";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ownNote } from "@/lib/community";
import { getFolders, getNoteSubjects } from "@/lib/notes";
import { buildTree, flatten } from "@/lib/folders";
import { TRASH_DAYS } from "@/lib/note-limits";
import { plainText } from "@/lib/note-text";
import { highlight, scoreNote, searchTerms, snippet, type Snippet } from "@/lib/note-search";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { NoteCard, type NoteSummary } from "@/components/notes/note-card";
import { NoteActions, EmptyTrashButton, TrashActions } from "@/components/notes/note-actions";
import { FolderNav, type NavCurrent } from "@/components/notes/folder-nav";
import { ImportNotes } from "@/components/notes/import-notes";
import { cn, pluralize, timeAgo } from "@/lib/utils";

export const metadata: Metadata = { title: "Notes" };

type Params = { subject?: string; q?: string; tag?: string; view?: string; folder?: string };

/** Most notes a single list shows; search, a folder or a subject narrows larger libraries. */
const NOTES_LIMIT = 300;
const DAY = 86400000;

export default async function NotesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const params = await searchParams;
  const { subject, tag } = params;
  const query = params.q?.trim().slice(0, 200) || undefined;
  const terms = query ? searchTerms(query) : [];

  const folders = await getFolders(user.id);
  const tree = buildTree(folders);
  const flat = flatten(tree);
  const folder = params.folder ? flat.find((f) => f.id === params.folder) : undefined;
  const view = folder ? null : (["favorites", "unfiled", "trash"] as const).find((v) => v === params.view) ?? "all";
  const current: NavCurrent = folder ? { folder: folder.id } : { view: view! };
  const trash = view === "trash";
  const now = new Date();
  const trashCutoff = new Date(+now - TRASH_DAYS * DAY);

  const scope: Prisma.NoteWhereInput = trash
    ? { userId: user.id, deletedAt: { gte: trashCutoff } }
    : {
        ...ownNote(user.id),
        ...(view === "favorites" ? { favoritedAt: { not: null } } : {}),
        ...(view === "unfiled" ? { folderId: null } : {}),
        ...(folder ? { folderId: folder.id } : {}),
      };
  const where: Prisma.NoteWhereInput = {
    ...scope,
    ...(subject !== undefined ? { subject } : {}),
    ...(tag ? { tags: { some: { tag: { name: tag } } } } : {}),
    // Every word must match somewhere. LIKE narrows the candidates; ranking happens below.
    ...(terms.length
      ? {
          AND: terms.map((t) => ({
            OR: [
              { title: { contains: t } },
              { description: { contains: t } },
              { subject: { contains: t } },
              { content: { contains: t } },
              { tags: { some: { tag: { name: { contains: t } } } } },
            ],
          })),
        }
      : {}),
  };

  const [rows, subjects, counts] = await Promise.all([
    db.note.findMany({
      where,
      orderBy: trash
        ? [{ deletedAt: "desc" }]
        : [{ pinnedAt: { sort: "desc", nulls: "last" } }, { updatedAt: "desc" }],
      include: { tags: { include: { tag: true } } },
      // Full text only for search (ranking and snippets); lists use the stored excerpt.
      omit: { content: !terms.length },
      take: NOTES_LIMIT,
    }),
    trash ? Promise.resolve([]) : getNoteSubjects(user.id),
    Promise.all([
      db.note.count({ where: ownNote(user.id) }),
      db.note.count({ where: { ...ownNote(user.id), favoritedAt: { not: null } } }),
      db.note.count({ where: { ...ownNote(user.id), folderId: null } }),
      db.note.count({ where: { userId: user.id, deletedAt: { gte: trashCutoff } } }),
      db.note.groupBy({ by: ["folderId"], where: { ...ownNote(user.id), folderId: { not: null } }, _count: true }),
    ]),
  ]);
  const [all, favorites, unfiled, trashed, byFolderRows] = counts;
  const byFolder = Object.fromEntries(byFolderRows.map((r) => [r.folderId!, r._count]));
  const pathOf = new Map(flat.map((f) => [f.id, f.path.join(" / ")]));

  type Row = NoteSummary & { score: number; snippet?: Snippet; titleParts?: Snippet };
  let notes: Row[] = rows.map((n) => {
    const tags = n.tags.map((t) => t.tag.name);
    const base = { ...n, tags, score: 0 };
    if (!terms.length) return base;
    const content = (n as { content?: string }).content ?? "";
    const score = scoreNote({ title: n.title, description: n.description, subject: n.subject, tags, content }, terms);
    const inDescription = terms.some((t) => n.description.toLowerCase().includes(t));
    return {
      ...base,
      score,
      titleParts: highlight(n.title, terms),
      snippet: snippet(inDescription ? n.description : plainText(content), terms),
    };
  });
  if (terms.length) notes = notes.filter((n) => n.score > 0).sort((a, b) => b.score - a.score || +b.updatedAt - +a.updatedAt);

  const filtering = subject !== undefined || !!query || !!tag;
  const hrefWith = (patch: Partial<Params>) => {
    const p = new URLSearchParams();
    const merged: Params = { view: view && view !== "all" ? view : undefined, folder: folder?.id, subject, q: query, tag, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== null) p.set(k, v);
    const s = p.toString();
    return s ? `/notes?${s}` : "/notes";
  };

  const heading = folder ? folder.name : view === "favorites" ? "Favorites" : view === "unfiled" ? "Not in a folder" : trash ? "Trash" : "Notes";
  const children = folder ? folder.children : [];
  const folderTree = flat;

  const card = (n: Row, showFolder: boolean) => (
    <NoteCard
      key={n.id}
      note={n}
      snippet={n.snippet}
      title={n.titleParts}
      folderPath={showFolder && n.folderId ? pathOf.get(n.folderId) : undefined}
      footer={trash && n.deletedAt ? <TrashFooter deletedAt={n.deletedAt} now={now} /> : undefined}
      actions={
        trash ? (
          <TrashActions id={n.id} title={n.title} />
        ) : (
          <NoteActions
            note={{ id: n.id, title: n.title, pinned: !!n.pinnedAt, favorite: !!n.favoritedAt, folderId: n.folderId ?? null, isDraft: n.isDraft }}
            folders={folderTree}
          />
        )
      }
    />
  );
  // Folder names help when a list mixes notes from many folders.
  const mixed = !folder && view !== "unfiled";

  const nav = <FolderNav tree={tree} counts={{ all, favorites, unfiled, trash: trashed, byFolder }} current={current} />;
  const newHref = folder ? `/notes/new?folder=${folder.id}` : "/notes/new";

  const pinned = !trash && !filtering ? notes.filter((n) => n.pinnedAt) : [];
  const rest = pinned.length ? notes.filter((n) => !n.pinnedAt) : notes;
  const groupBySubject = view === "all" && !filtering;
  const groups = new Map<string, Row[]>();
  if (groupBySubject) for (const n of rest) groups.set(n.subject || "", [...(groups.get(n.subject || "") ?? []), n]);
  const grouped = [...groups.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));

  return (
    <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside aria-label="Folders" className="hidden lg:block">
        <div className="sticky top-6">{nav}</div>
      </aside>

      <div className="min-w-0">
        <details className="mb-4 rounded-xl border border-line bg-surface lg:hidden">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 text-sm font-medium text-ink">
            <Folder className="h-4 w-4 text-muted" aria-hidden /> Folders and views
            <span className="ml-auto truncate font-normal text-muted">{heading}</span>
          </summary>
          <div className="border-t border-line p-3">{nav}</div>
        </details>

        {folder && folder.path.length > 1 && (
          <nav aria-label="Folder path" className="mb-2 text-sm text-muted">
            <ol className="flex flex-wrap items-center gap-1">
              {folder.path.slice(0, -1).map((name, i) => {
                const ancestor = flat.find((f) => f.path.length === i + 1 && f.path.every((p, j) => p === folder.path[j]));
                return (
                  <li key={i} className="flex items-center gap-1">
                    {ancestor ? <Link href={`/notes?folder=${ancestor.id}`} className="hover:text-ink hover:underline">{name}</Link> : name}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        <PageHeader
          title={heading}
          description={
            trash
              ? `Notes here are deleted for good ${TRASH_DAYS} days after you trash them.`
              : view === "all" && all
                ? `${pluralize(all, "note")} across ${pluralize(subjects.filter((s) => s.subject).length, "subject")}`
                : undefined
          }
          actions={
            trash ? (
              trashed > 0 && <EmptyTrashButton count={trashed} />
            ) : (
              <div className="flex flex-wrap gap-2">
                <ImportNotes folderId={folder?.id ?? null} folderName={folder?.name} />
                {all > 0 && (
                  <a href="/api/notes/export" download className={buttonClass({ variant: "secondary" })}>
                    <Download className="h-4 w-4" aria-hidden /> Export all
                  </a>
                )}
                <ButtonLink href="/scan" variant="secondary">
                  <ScanLine className="h-4 w-4" aria-hidden /> Scan
                </ButtonLink>
                <ButtonLink href={newHref}>
                  <Plus className="h-4 w-4" aria-hidden /> New note
                </ButtonLink>
              </div>
            )
          }
        />

        {children.length > 0 && (
          <ul className="mb-6 flex flex-wrap gap-2" aria-label="Folders inside">
            {children.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/notes?folder=${c.id}`}
                  className="touch-target inline-flex min-h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm text-ink-soft hover:border-line-strong hover:text-ink"
                >
                  <Folder className="h-4 w-4 text-muted" aria-hidden /> {c.name}
                  <span className="text-xs text-muted tabular-nums">{byFolder[c.id] ?? 0}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {all === 0 && !trash && view === "all" ? (
          <EmptyState
            icon={<BookOpenText className="h-5 w-5" />}
            title="No notes yet"
            description="Write your first note, or import Markdown files. Drafts save automatically while you type."
            action={
              <ButtonLink href="/notes/new">
                <Plus className="h-4 w-4" aria-hidden /> Create a note
              </ButtonLink>
            }
          />
        ) : (
          <>
            {!trash && (
              <div className="mb-6 space-y-3">
                <Form action="/notes" className="relative max-w-md" role="search">
                  {view && view !== "all" && <input type="hidden" name="view" value={view} />}
                  {folder && <input type="hidden" name="folder" value={folder.id} />}
                  {subject !== undefined && <input type="hidden" name="subject" value={subject} />}
                  {tag && <input type="hidden" name="tag" value={tag} />}
                  <SearchIcon />
                  <label htmlFor="note-search" className="sr-only">
                    Search {folder ? `in ${folder.name}` : "notes"}
                  </label>
                  <input
                    id="note-search"
                    name="q"
                    type="search"
                    defaultValue={query}
                    placeholder={folder ? `Search in ${folder.name}…` : "Search titles, text, tags…"}
                    className="h-10 w-full rounded-lg border border-faint bg-surface pr-3 pl-9 text-base text-ink placeholder:text-muted outline-none transition-[border-color,box-shadow] hover:border-muted focus:border-accent focus:ring-3 focus:ring-accent/20 sm:text-sm"
                  />
                </Form>
                {view === "all" && subjects.length > 0 && (
                  <nav className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Filter by subject">
                    <FilterChip href={hrefWith({ subject: undefined })} active={subject === undefined}>
                      All <span className="text-muted">{all}</span>
                    </FilterChip>
                    {subjects.map((s) => (
                      <FilterChip key={s.subject} href={hrefWith({ subject: s.subject })} active={subject === s.subject}>
                        {s.subject || "No subject"} <span className="text-muted">{s.count}</span>
                      </FilterChip>
                    ))}
                  </nav>
                )}
                {(tag || query) && (
                  <p className="text-sm text-muted" role="status">
                    {query && (
                      <>
                        {pluralize(notes.length, "result")} for <span className="font-medium text-ink">“{query}”</span>
                        {tag ? " " : ". "}
                      </>
                    )}
                    {tag && (
                      <>
                        {query ? "in" : "Showing"} notes tagged <span className="font-medium text-ink">#{tag}</span>.{" "}
                      </>
                    )}
                    <Link href={hrefWith({ tag: undefined, q: undefined })} className="font-medium text-accent hover:underline">
                      Clear
                    </Link>
                  </p>
                )}
              </div>
            )}

            {notes.length === NOTES_LIMIT && (
              <p className="mb-4 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-muted" role="status">
                Showing {NOTES_LIMIT} notes. Search, or open a folder or subject, to find others.
              </p>
            )}

            {notes.length === 0 ? (
              filtering ? (
                <EmptyState
                  icon={<Search className="h-5 w-5" />}
                  title="No matching notes"
                  description="Every word you search for must appear in the note. Try fewer or different words."
                  action={<ButtonLink href={hrefWith({ q: undefined, tag: undefined, subject: undefined })} variant="secondary">Clear search</ButtonLink>}
                />
              ) : (
                <EmptyState
                  icon={trash ? <Trash2 className="h-5 w-5" /> : view === "favorites" ? <Star className="h-5 w-5" /> : <Folder className="h-5 w-5" />}
                  title={trash ? "The trash is empty" : view === "favorites" ? "No favorites yet" : folder ? "This folder is empty" : "No notes match this view"}
                  description={
                    trash
                      ? "Notes you delete stay here for 30 days, so you can restore them."
                      : view === "favorites"
                        ? "Star a note to keep it here."
                        : folder
                          ? "Create a note here, or move notes in from their ⋯ menu."
                          : "Every note is in a folder."
                  }
                  action={
                    folder ? (
                      <ButtonLink href={newHref}>
                        <Plus className="h-4 w-4" aria-hidden /> New note here
                      </ButtonLink>
                    ) : undefined
                  }
                />
              )
            ) : (
              <div className="space-y-10">
                {pinned.length > 0 && (
                  <Section id="pinned" title="Pinned" count={pinned.length}>
                    {pinned.map((n) => card(n, mixed))}
                  </Section>
                )}
                {groupBySubject ? (
                  grouped.map(([name, list]) => (
                    <Section key={name || "__none"} id={`subject-${name || "none"}`} title={name || "No subject"} count={list.length}>
                      {list.map((n) => card(n, mixed))}
                    </Section>
                  ))
                ) : pinned.length > 0 ? (
                  rest.length > 0 && (
                    <Section id="others" title="Other notes" count={rest.length}>
                      {rest.map((n) => card(n, mixed))}
                    </Section>
                  )
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3 min-[120rem]:grid-cols-4">{rest.map((n) => card(n, mixed || !!query))}</div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Section({ id, title, count, children }: { id: string; title: string; count: number; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-lg font-semibold text-ink">
        {title} <span className="ml-1 text-base font-normal text-muted tabular-nums">{count}</span>
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3 min-[120rem]:grid-cols-4">{children}</div>
    </section>
  );
}

function TrashFooter({ deletedAt, now }: { deletedAt: Date; now: Date }) {
  const daysLeft = Math.max(0, Math.ceil((+deletedAt + TRASH_DAYS * DAY - +now) / DAY));
  return (
    <>
      Deleted {timeAgo(deletedAt)} · {daysLeft <= 1 ? "goes in a day" : `${daysLeft} days left`}
    </>
  );
}

function FilterChip({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm whitespace-nowrap transition-colors max-sm:min-h-10",
        active ? "border-accent bg-accent-soft font-medium text-accent" : "border-line bg-surface text-ink-soft hover:border-line-strong",
      )}
    >
      {children}
    </Link>
  );
}
