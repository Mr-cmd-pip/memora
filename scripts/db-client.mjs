// A Prisma client for the maintenance scripts. Prisma 7 needs an adapter; this uses the local SQLite file
// in DATABASE_URL (a relative file:./ path is read from the prisma/ folder, as in the app).
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";

function localUrl() {
  const raw = process.env.DATABASE_URL || "file:./dev.db";
  return raw.startsWith("file:./") || raw.startsWith("file:../") ? `file:${path.resolve("prisma", raw.slice(5))}` : raw;
}

export const createDb = () => new PrismaClient({ adapter: new PrismaLibSql({ url: localUrl() }) });
