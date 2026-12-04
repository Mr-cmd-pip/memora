import "server-only";
import { db } from "./db";
import { ownNote } from "./community";

/** Distinct subjects the user has used (outside the trash), for filters and the subject picker. */
export async function getNoteSubjects(userId: string) {
  const rows = await db.note.groupBy({
    by: ["subject"],
    where: ownNote(userId),
    _count: { _all: true },
    orderBy: { subject: "asc" },
  });
  return rows.map((r) => ({ subject: r.subject, count: r._count._all }));
}

/** One of the user's own notes, outside the trash. */
export async function getOwnNote(userId: string, id: string) {
  return db.note.findFirst({
    where: { id, ...ownNote(userId) },
    include: {
      tags: { include: { tag: true }, orderBy: { tag: { name: "asc" } } },
      folder: { select: { id: true, name: true } },
      _count: { select: { likes: true, saves: true, views: true } },
    },
  });
}

/** The user's folders, flat (the tree is built on the client). */
export function getFolders(userId: string) {
  return db.folder.findMany({ where: { userId }, select: { id: true, name: true, parentId: true }, orderBy: { name: "asc" } });
}
