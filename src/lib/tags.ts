import "server-only";
import { db } from "./db";

/** Upsert tag names and return join-row payloads ({ tagId }). */
export async function tagConnections(names: string[]) {
  const tags = await Promise.all(
    names.map((name) => db.tag.upsert({ where: { name }, update: {}, create: { name } })),
  );
  return tags.map((t) => ({ tagId: t.id }));
}

/** Remove tags no note or deck uses any more. */
export async function pruneTags() {
  await db.tag.deleteMany({ where: { notes: { none: {} }, decks: { none: {} } } });
}

export function uniqueTarget(e: unknown): string {
  const target = (e as { meta?: { target?: unknown } })?.meta?.target;
  return Array.isArray(target) ? target.join(",") : String(target ?? "");
}
