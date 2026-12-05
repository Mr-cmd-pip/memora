import "server-only";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { localDatabaseUrl } from "./db-url";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * With TURSO_DATABASE_URL set (e.g. on Vercel, whose filesystem doesn't persist),
 * queries go to the hosted Turso database. Otherwise the local SQLite file in DATABASE_URL.
 * Prisma 7 always talks to the database through an adapter, so both cases use libSQL.
 */
function createClient() {
  const turso = process.env.TURSO_DATABASE_URL;
  const adapter = turso
    ? new PrismaLibSql({ url: turso, authToken: process.env.TURSO_AUTH_TOKEN })
    : new PrismaLibSql({ url: localDatabaseUrl() });
  return new PrismaClient({ adapter });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
