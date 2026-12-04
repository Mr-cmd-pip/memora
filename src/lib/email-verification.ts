import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { appUrl, sendEmail } from "./email";
import { log } from "./logger";

/*
 * Email confirmation. A link with a random single-use token is sent to the address; only its
 * sha256 is stored. Three purposes:
 *   verify: confirm the account's current address (after sign-up, or on request).
 *   change: confirm a NEW address; the account's email only changes once the link is used,
 *           so nobody can switch their account to an address they don't control.
 *   reset:  set a new password. Proves control of the address, so it also confirms it and
 *           signs every device out: whoever registered someone else's address loses the account.
 * Links expire after 24 hours (resets after 1 hour); a new link cancels the previous one.
 */

export const TOKEN_TTL_MS = 24 * 60 * 60_000;
export const RESET_TTL_MS = 60 * 60_000;
export type Purpose = "verify" | "change" | "reset";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

async function issue(userId: string, purpose: Purpose, email: string, ttl = TOKEN_TTL_MS) {
  const token = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.emailToken.deleteMany({ where: { OR: [{ userId, purpose, usedAt: null }, { expiresAt: { lt: new Date(Date.now() - TOKEN_TTL_MS) } }] } }),
    db.emailToken.create({ data: { id: hash(token), userId, purpose, email, expiresAt: new Date(Date.now() + ttl) } }),
  ]);
  return token;
}

function link(token: string, path = "/verify-email") {
  return `${appUrl()}${path}?token=${encodeURIComponent(token)}`;
}

/** Sends a link confirming the account's current address. Returns false if it couldn't be sent. */
export async function sendVerificationEmail(user: { id: string; name: string; email: string }) {
  try {
    const token = await issue(user.id, "verify", user.email);
    return await sendEmail({
      to: user.email,
      subject: "Confirm your email for Card.io",
      text: `Hi ${user.name},\n\nConfirm that this is your email address for Card.io:\n\n${link(token)}\n\nThe link works once and expires in 24 hours. If you didn't create a Card.io account, ignore this email.\n`,
    });
  } catch (e) {
    log.error("email.verify_issue_failed", undefined, e);
    return false;
  }
}

/** Sends a link to a new address. The account keeps its current email until the link is used. */
export async function sendEmailChange(user: { id: string; name: string }, newEmail: string) {
  try {
    const token = await issue(user.id, "change", newEmail);
    return await sendEmail({
      to: newEmail,
      subject: "Confirm your new email for Card.io",
      text: `Hi ${user.name},\n\nConfirm that you want to use this address for your Card.io account:\n\n${link(token)}\n\nThe link works once and expires in 24 hours. Your account keeps its current email until you use it. If you didn't ask for this, ignore this email.\n`,
    });
  } catch (e) {
    log.error("email.change_issue_failed", undefined, e);
    return false;
  }
}

/** The new address waiting for confirmation, if any. */
export async function pendingEmailChange(userId: string) {
  const t = await db.emailToken.findFirst({
    where: { userId, purpose: "change", usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { email: true },
  });
  return t?.email ?? null;
}

export type TokenCheck =
  | { ok: true; purpose: Purpose; email: string }
  | { ok: false; reason: "invalid" | "expired" | "used" };

/** Looks a token up without using it. Only the listed purposes are accepted. */
export async function checkToken(token: string, purposes: Purpose[] = ["verify", "change"]): Promise<TokenCheck> {
  if (!token || token.length > 100) return { ok: false, reason: "invalid" };
  const t = await db.emailToken.findUnique({ where: { id: hash(token) }, include: { user: { select: { email: true } } } });
  if (!t || !purposes.includes(t.purpose as Purpose)) return { ok: false, reason: "invalid" };
  if (t.usedAt) return { ok: false, reason: "used" };
  if (t.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };
  // "verify" and "reset" links are only good for the address the account still has.
  if (t.purpose !== "change" && t.email !== t.user.email) return { ok: false, reason: "invalid" };
  return { ok: true, purpose: t.purpose as Purpose, email: t.email };
}

export type ConfirmResult =
  | { ok: true; purpose: Purpose; email: string; previousEmail: string; name: string }
  | { ok: false; reason: "invalid" | "expired" | "used" | "taken" };

/** Uses a token: marks the address confirmed (and, for a change, switches the account to it). */
export async function confirmToken(token: string): Promise<ConfirmResult> {
  const check = await checkToken(token);
  if (!check.ok) return check;
  const id = hash(token);
  try {
    return await db.$transaction(async (tx) => {
      // Claim the token first so the same link can't be used twice at once.
      const claimed = await tx.emailToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });
      if (claimed.count !== 1) return { ok: false as const, reason: "used" as const };
      const t = await tx.emailToken.findUniqueOrThrow({ where: { id }, include: { user: { select: { email: true, name: true } } } });
      await tx.user.update({ where: { id: t.userId }, data: { email: t.email, emailVerifiedAt: new Date() } });
      // Any other outstanding links for this account are now stale.
      await tx.emailToken.deleteMany({ where: { userId: t.userId, usedAt: null } });
      return { ok: true as const, purpose: t.purpose as Purpose, email: t.email, previousEmail: t.user.email, name: t.user.name };
    });
  } catch (e) {
    // Someone else took the new address after the link was sent.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, reason: "taken" };
    throw e;
  }
}

/** Tells the old address that the account's email was changed. */
export async function notifyEmailChanged(previousEmail: string, name: string) {
  await sendEmail({
    to: previousEmail,
    subject: "Your Card.io email was changed",
    text: `Hi ${name},\n\nThe email address for your Card.io account was just changed, so this address will no longer receive messages from Card.io.\n\nIf you didn't make this change, sign in and change your password right away.\n`,
  });
}

/** Emails a password reset link. The caller never reveals whether the account exists. */
export async function sendPasswordReset(user: { id: string; name: string; email: string }) {
  try {
    const token = await issue(user.id, "reset", user.email, RESET_TTL_MS);
    return await sendEmail({
      to: user.email,
      subject: "Reset your Card.io password",
      text: `Hi ${user.name},\n\nSomeone asked to reset the password for the Card.io account with this email address. To choose a new password, open:\n\n${link(token, "/reset-password")}\n\nThe link works once and expires in 1 hour. Resetting signs the account out on every device. If you didn't ask for this, ignore this email; your password stays the same.\n`,
    });
  } catch (e) {
    log.error("email.reset_issue_failed", undefined, e);
    return false;
  }
}

export type ResetResult = { ok: true; userId: string } | { ok: false; reason: "invalid" | "expired" | "used" };

/** Uses a reset link: sets the new password, confirms the address and ends every session. */
export async function resetPassword(token: string, passwordHash: string): Promise<ResetResult> {
  const check = await checkToken(token, ["reset"]);
  if (!check.ok) return check;
  const id = hash(token);
  return db.$transaction(async (tx) => {
    const claimed = await tx.emailToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) return { ok: false as const, reason: "used" as const };
    const t = await tx.emailToken.findUniqueOrThrow({ where: { id } });
    await tx.user.update({ where: { id: t.userId }, data: { passwordHash, emailVerifiedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId: t.userId } });
    await tx.emailToken.deleteMany({ where: { userId: t.userId, usedAt: null } });
    return { ok: true as const, userId: t.userId };
  });
}
