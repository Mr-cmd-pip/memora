// Apply prisma/migrations/*/migration.sql to the Turso database, each one once.
// `prisma migrate deploy` can't reach Turso, so this stands in for it.
// Usage: TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... npm run db:deploy:turso
import { createClient } from "@libsql/client";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const url = process.env.TURSO_DATABASE_URL;
if (!url) {
  console.error("TURSO_DATABASE_URL is not set.");
  process.exit(1);
}
const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

await client.execute(
  "CREATE TABLE IF NOT EXISTS _turso_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
);
const done = new Set((await client.execute("SELECT name FROM _turso_migrations")).rows.map((r) => r.name));

const dir = path.join(process.cwd(), "prisma", "migrations");
const names = (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();

let applied = 0;
for (const name of names) {
  if (done.has(name)) continue;
  const sql = await readFile(path.join(dir, name, "migration.sql"), "utf8");
  console.log(`Applying ${name}`);
  // executeMultiple runs the whole file; the migration then records itself.
  await client.executeMultiple(sql);
  await client.execute({ sql: "INSERT INTO _turso_migrations (name) VALUES (?)", args: [name] });
  applied++;
}
console.log(applied ? `Applied ${applied} migration(s).` : "Database is up to date.");
client.close();
