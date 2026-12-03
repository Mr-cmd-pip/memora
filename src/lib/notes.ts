import "server-only";
import { db } from "./db";

/** Distinct subjects the user has used, for filters and the subject picker. */
export async function getNoteSubjects(userId: string) {
  const rows = await db.note.groupBy({
    by: ["subject"],
    where: { userId },
    _count: { _all: true },
    orderBy: { subject: "asc" },
  });
  return rows.map((r) => ({ subject: r.subject, count: r._count._all }));
}

export async function getOwnNote(userId: string, id: string) {
  return db.note.findFirst({
    where: { id, userId },
    include: {
      tags: { include: { tag: true }, orderBy: { tag: { name: "asc" } } },
      _count: { select: { likes: true, saves: true, views: true } },
    },
  });
}
