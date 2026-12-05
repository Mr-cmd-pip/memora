import { log } from "./lib/logger";

/** Node-only startup checks, loaded from instrumentation.ts. */
export async function checkStartup() {

  const turso = process.env.TURSO_DATABASE_URL;
  if (turso && !process.env.TURSO_AUTH_TOKEN && !turso.startsWith("file:")) {
    log.warn("config.turso_token_missing", { hint: "Set TURSO_AUTH_TOKEN (turso db tokens create <db>)." });
  }
  // Prisma's schema still reads DATABASE_URL even when queries go to Turso through the adapter.
  const db = process.env.DATABASE_URL ?? (turso ? "file:/tmp/unused.db" : undefined);
  if (turso && !process.env.DATABASE_URL) process.env.DATABASE_URL = db;
  if (!db) {
    log.error("config.missing", { variable: "DATABASE_URL" });
    throw new Error("DATABASE_URL is not set. See .env.example and DEPLOYMENT.md.");
  }
  // A relative SQLite path resolves next to the generated Prisma client, not the project,
  // so in production it would silently open a new, empty database. Refuse to start instead.
  if (!turso && process.env.NODE_ENV === "production" && db.startsWith("file:") && !db.startsWith("file:/")) {
    log.error("config.relative_database_path", {
      hint: "Set DATABASE_URL to an absolute path, e.g. file:/data/cardio.db",
    });
    throw new Error("DATABASE_URL must be an absolute file: path in production (e.g. file:/data/cardio.db).");
  }
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    log.warn("config.ai_disabled", { hint: "Set GOOGLE_GENERATIVE_AI_API_KEY to enable AI features. Everything else works without it." });
  }
  if (process.env.NODE_ENV === "production") {
    if (!process.env.APP_URL) log.warn("config.app_url_missing", { hint: "Set APP_URL (e.g. https://cardio.example.com). Links in confirmation emails need it." });
    if (!process.env.SMTP_URL || !process.env.EMAIL_FROM) {
      log.warn("config.email_disabled", { hint: "Set SMTP_URL and EMAIL_FROM. Without them confirmation emails aren't sent, so new users can't publish." });
    }
  }
  if (process.env.ADMIN_EMAILS) {
    log.warn("config.admin_emails_ignored", { hint: "ADMIN_EMAILS no longer grants admin access. Set ADMIN_USER_IDS instead (find IDs with `npm run admin:id -- <email>`)." });
  }
  for (const v of Object.keys(process.env)) {
    if (v.startsWith("NEXT_PUBLIC_") && /KEY|SECRET|TOKEN/i.test(v)) log.warn("config.public_secret", { variable: v, hint: "Secrets must not use the NEXT_PUBLIC_ prefix." });
  }
  // SQLite tuning. WAL lets reads continue during a write and is stored in the database
  // file, so this only needs to succeed once; it's harmless to repeat.
  if (!turso && db.startsWith("file:")) {
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaLibSql } = await import("@prisma/adapter-libsql");
    const { localDatabaseUrl } = await import("@/lib/db-url");
    const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url: localDatabaseUrl() }) });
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
