#!/usr/bin/env node
// Consistent online backup of the SQLite database (safe while the app is running).
// Usage: node scripts/backup.mjs [backup-directory]   (default: ./backups, or /backups in Docker)
// Keeps the 14 most recent backups.
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

const dir = resolve(process.argv[2] ?? (process.env.BACKUP_DIR || (process.env.NODE_ENV === "production" ? "/backups" : "./backups")));
const KEEP = Number(process.env.BACKUP_KEEP || 14);
mkdirSync(dir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = join(dir, `cardio-${stamp}.db`);
if (/['\0]/.test(file)) throw new Error("Unsafe backup path");

const db = new PrismaClient();
try {
  // VACUUM INTO writes a compact, transactionally consistent copy.
  await db.$executeRawUnsafe(`VACUUM INTO '${file}'`);
  console.log(JSON.stringify({ time: new Date().toISOString(), level: "info", event: "backup.created", file }));
} finally {
  await db.$disconnect();
}

const old = readdirSync(dir).filter((f) => /^cardio-.*\.db$/.test(f)).sort().reverse().slice(KEEP);
for (const f of old) rmSync(join(dir, f));
