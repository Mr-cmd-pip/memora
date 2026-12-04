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
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY && !process.env.OPENAI_API_KEY) {
    log.warn("config.ai_disabled", { hint: "Set GOOGLE_GENERATIVE_AI_API_KEY to enable AI features. Everything else works without it." });
  }
  for (const v of Object.keys(process.env)) {
    if (v.startsWith("NEXT_PUBLIC_") && /KEY|SECRET|TOKEN/i.test(v)) log.warn("config.public_secret", { variable: v, hint: "Secrets must not use the NEXT_PUBLIC_ prefix." });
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
