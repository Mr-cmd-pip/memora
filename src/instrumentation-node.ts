import { log } from "./lib/logger";

/** Node-only startup checks, loaded from instrumentation.ts. */
export async function checkStartup() {

  const db = process.env.DATABASE_URL;
  if (!db) {
    log.error("config.missing", { variable: "DATABASE_URL" });
    throw new Error("DATABASE_URL is not set. See .env.example and DEPLOYMENT.md.");
  }
  // A relative SQLite path resolves next to the generated Prisma client, not the project,
  // so in production it would silently open a new, empty database. Refuse to start instead.
  if (process.env.NODE_ENV === "production" && db.startsWith("file:") && !db.startsWith("file:/")) {
    log.error("config.relative_database_path", {
      hint: "Set DATABASE_URL to an absolute path, e.g. file:/data/cardio.db",
    });
    throw new Error("DATABASE_URL must be an absolute file: path in production (e.g. file:/data/cardio.db).");
  }
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN && !process.env.ANTHROPIC_PROFILE) {
    log.warn("config.ai_disabled", { hint: "Set ANTHROPIC_API_KEY to enable AI features. Everything else works without it." });
  }
  // SQLite tuning. WAL lets reads continue during a write and is stored in the database
  // file, so this only needs to succeed once; it's harmless to repeat.
  if (db.startsWith("file:")) {
    const { PrismaClient } = await import("@prisma/client");
    const prisma = new PrismaClient();
    try {
      await prisma.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
      await prisma.$queryRawUnsafe("PRAGMA synchronous=NORMAL;");
    } catch (e) {
      log.warn("db.pragma_failed", undefined, e);
    } finally {
      await prisma.$disconnect();
    }
  }
  log.info("server.start", { node: process.version, env: process.env.NODE_ENV });
}
