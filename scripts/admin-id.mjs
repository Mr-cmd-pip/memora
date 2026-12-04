#!/usr/bin/env node
// Print the account ID for an email, to put in ADMIN_USER_IDS.
// Usage: node scripts/admin-id.mjs you@example.com   (or: npm run admin:id -- you@example.com)
// Check the creation date and username: if the account isn't one you created, someone else
// registered that email first. Don't make it an admin.
import { PrismaClient } from "@prisma/client";

const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!email) {
  console.error("Usage: node scripts/admin-id.mjs <email>");
  process.exit(1);
}

const db = new PrismaClient();
try {
  const user = await db.user.findUnique({ where: { email }, select: { id: true, username: true, createdAt: true, emailVerifiedAt: true } });
  if (!user) {
    console.error(`No account with the email ${email}. Register it in the app first.`);
    process.exit(1);
  }
  console.log(`ID:       ${user.id}`);
  console.log(`Username: ${user.username}`);
  console.log(`Created:  ${user.createdAt.toISOString()}`);
  console.log(`Email:    ${user.emailVerifiedAt ? `confirmed ${user.emailVerifiedAt.toISOString()}` : "NOT confirmed. Confirm it in the app before making this account an admin."}`);
  console.log(`\nAdd it to ADMIN_USER_IDS (comma-separated) and restart the app.`);
} finally {
  await db.$disconnect();
}
