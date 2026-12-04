import "server-only";
import { db } from "./db";

export async function getOwnDeck(userId: string, id: string) {
  return db.deck.findFirst({
    where: { id, userId },
    include: {
      cards: { orderBy: { position: "asc" } },
      tags: { include: { tag: true }, orderBy: { tag: { name: "asc" } } },
    },
  });
}

/** Subjects used across the user's notes and decks, for pickers. */
export async function getAllSubjects(userId: string) {
  const [notes, decks] = await Promise.all([
    db.note.findMany({ where: { userId, deletedAt: null, subject: { not: "" } }, distinct: ["subject"], select: { subject: true } }),
    db.deck.findMany({ where: { userId, subject: { not: "" } }, distinct: ["subject"], select: { subject: true } }),
  ]);
  return [...new Set([...notes, ...decks].map((r) => r.subject))].sort((a, b) => a.localeCompare(b));
}
