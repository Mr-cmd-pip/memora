import path from "node:path";

/**
 * The local database address. DATABASE_URL is a SQLite file; a relative one (file:./dev.db) is read
 * from the prisma/ folder, as it always was here, and the tests rely on it.
 */
export function localDatabaseUrl(raw = process.env.DATABASE_URL): string {
  const value = raw || "file:./dev.db";
  if (value.startsWith("file:./") || value.startsWith("file:../")) return `file:${path.resolve("prisma", value.slice(5))}`;
  return value;
}
