import path from "node:path";
import type { PrismaConfig } from "prisma";

/**
 * Prisma 7 keeps the database address here, not in schema.prisma, and no longer reads .env itself.
 * This file stands alone (no app imports, no packages beyond Prisma's types) so the Docker image can
 * run `prisma migrate deploy` with it. A relative DATABASE_URL (file:./dev.db) is read from prisma/.
 */
try {
  process.loadEnvFile(".env");
} catch {
  // No .env (production sets real environment variables): nothing to load.
}

const raw = process.env.DATABASE_URL || "file:./dev.db";
const url = raw.startsWith("file:./") || raw.startsWith("file:../") ? `file:${path.resolve("prisma", raw.slice(5))}` : raw;

export default {
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url },
} satisfies PrismaConfig;
