import { NextResponse, type NextRequest } from "next/server";
import { strToU8, zipSync, type Zippable } from "fflate";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ownNote } from "@/lib/community";
import { buildTree, flatten } from "@/lib/folders";
import { safeFileName, toMarkdownFile, uniqueName } from "@/lib/note-text";
import { limit, retryMessage } from "@/lib/rate-limit";

export const runtime = "nodejs";

const err = (error: string, status: number) => new NextResponse(error, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** RFC 6266 filename: an ASCII fallback plus the real (UTF-8) name. */
function attachment(name: string) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Export notes as Markdown with YAML front matter (title, description, subject, category, tags, folder).
 * GET ?id=<noteId> → one .md file. No id → a .zip of every note (trash excluded), in folders.
 * The zip is the format the importer reads back.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return err("Please log in again.", 401);
  const rl = limit("write", user.id);
  if (!rl.ok) return err(retryMessage(rl, "You're exporting too often"), 429);

  const folders = await db.folder.findMany({ where: { userId: user.id }, select: { id: true, name: true, parentId: true } });
  const paths = new Map(flatten(buildTree(folders)).map((f) => [f.id, f.path]));
  const fileOf = (n: { title: string; description: string; subject: string; category: string; content: string; folderId: string | null; tags: { tag: { name: string } }[] }) =>
    toMarkdownFile({
      title: n.title,
      description: n.description,
      subject: n.subject,
      category: n.category,
      tags: n.tags.map((t) => t.tag.name).sort(),
      folder: (n.folderId && paths.get(n.folderId)) || [],
      content: n.content,
    });

  const id = request.nextUrl.searchParams.get("id");
  if (id) {
    const note = await db.note.findFirst({ where: { id: id.slice(0, 64), ...ownNote(user.id) }, include: { tags: { include: { tag: true } } } });
    if (!note) return err("Note not found.", 404);
    return new NextResponse(fileOf(note), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": attachment(`${safeFileName(note.title, "Untitled note")}.md`),
        "Cache-Control": "private, no-store",
      },
    });
  }

  const notes = await db.note.findMany({
    where: ownNote(user.id),
    include: { tags: { include: { tag: true } } },
    orderBy: { createdAt: "asc" },
  });
  // Files sit in folders mirroring the user's folders; names are made unique per folder.
  const taken = new Map<string, Set<string>>();
  const tree: Zippable = {};
  for (const n of notes) {
    const dirs = ((n.folderId && paths.get(n.folderId)) || []).map((p) => safeFileName(p, "Folder"));
    const dirKey = dirs.join("/").toLowerCase();
    if (!taken.has(dirKey)) taken.set(dirKey, new Set());
    const name = uniqueName(safeFileName(n.title, "Untitled note"), taken.get(dirKey)!, ".md");
    let node = tree;
    for (const d of dirs) node = (node[d] ??= {}) as Zippable;
    node[name] = strToU8(fileOf(n));
  }
  const zip = zipSync(tree, { level: 6 });
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(Buffer.from(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": attachment(`memora-notes-${date}.zip`),
      "Cache-Control": "private, no-store",
    },
  });
}
