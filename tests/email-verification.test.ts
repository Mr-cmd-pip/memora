import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Email confirmation tokens against a throwaway SQLite database (prisma/test-email.db, never
 * dev.db). No SMTP is configured, so in tests "sent" emails are printed to the console; they
 * are captured here to read the link.
 */

let ev: typeof import("@/lib/email-verification");
let db: typeof import("@/lib/db").db;
const outbox: string[] = [];

const lastToken = () => {
  const m = /(?:verify-email|reset-password)\?token=([A-Za-z0-9_%-]+)/.exec(outbox.at(-1) ?? "");
  if (!m) throw new Error("no link in the last email");
  return decodeURIComponent(m[1]!);
};
const lastTo = () => /To: (\S+)/.exec(outbox.at(-1) ?? "")?.[1];

let n = 0;
const makeUser = (email: string) =>
  db.user.create({ data: { email, username: `u${Date.now()}${n++}`, name: "Pat", passwordHash: "x" } });

beforeAll(async () => {
  rmSync("prisma/test-email.db", { force: true });
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:./test-email.db" }, stdio: "ignore" });
  Object.assign(process.env, { DATABASE_URL: "file:./test-email.db", SMTP_URL: "", EMAIL_FROM: "", APP_URL: "https://cardio.test" });
  vi.spyOn(console, "info").mockImplementation((msg: unknown) => void outbox.push(String(msg)));
  ev = await import("@/lib/email-verification");
  db = (await import("@/lib/db")).db;
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  rmSync("prisma/test-email.db", { force: true });
});

beforeEach(() => {
  outbox.length = 0;
});

describe("email confirmation", () => {
  it("confirms the current address with a single-use link built from APP_URL", async () => {
    const u = await makeUser(`a${n}@example.com`);
    expect(await ev.sendVerificationEmail(u)).toBe(true);
    expect(outbox.at(-1)).toContain("https://cardio.test/verify-email?token=");
    expect(lastTo()).toBe(u.email);
    const token = lastToken();

    // Only the hash is stored.
    expect(await db.emailToken.count({ where: { id: token } })).toBe(0);
    expect(await ev.checkToken(token)).toMatchObject({ ok: true, purpose: "verify", email: u.email });

    expect(await ev.confirmToken(token)).toMatchObject({ ok: true, purpose: "verify" });
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).emailVerifiedAt).toBeInstanceOf(Date);
    expect(await ev.confirmToken(token)).toEqual({ ok: false, reason: "used" });
  });

  it("rejects unknown, expired and replaced links", async () => {
    expect(await ev.checkToken("nope")).toEqual({ ok: false, reason: "invalid" });
    const u = await makeUser(`b${n}@example.com`);
    await ev.sendVerificationEmail(u);
    const first = lastToken();
    await ev.sendVerificationEmail(u);
    const second = lastToken();
    expect(await ev.checkToken(first)).toEqual({ ok: false, reason: "invalid" }); // replaced by the newer link
    await db.emailToken.updateMany({ where: { userId: u.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await ev.confirmToken(second)).toEqual({ ok: false, reason: "expired" });
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).emailVerifiedAt).toBeNull();
  });

  it("changes the email only when the link sent to the new address is used", async () => {
    const u = await makeUser(`c${n}@example.com`);
    const newEmail = `c-new${n}@example.com`;
    expect(await ev.sendEmailChange(u, newEmail)).toBe(true);
    expect(lastTo()).toBe(newEmail);
    const token = lastToken();
    expect(await ev.pendingEmailChange(u.id)).toBe(newEmail);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).email).toBe(u.email); // not changed yet

    const r = await ev.confirmToken(token);
    expect(r).toMatchObject({ ok: true, purpose: "change", email: newEmail, previousEmail: u.email });
    const after = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.email).toBe(newEmail);
    expect(after.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await ev.pendingEmailChange(u.id)).toBeNull();
  });

  it("a link for the old address stops working once the email changes", async () => {
    const u = await makeUser(`d${n}@example.com`);
    await ev.sendVerificationEmail(u);
    const verifyOld = lastToken();
    await db.user.update({ where: { id: u.id }, data: { email: `d-other${n}@example.com` } });
    expect(await ev.confirmToken(verifyOld)).toEqual({ ok: false, reason: "invalid" });
  });

  it("refuses a change to an address another account took in the meantime, and keeps the link unused", async () => {
    const u = await makeUser(`e${n}@example.com`);
    const wanted = `e-wanted${n}@example.com`;
    await ev.sendEmailChange(u, wanted);
    const token = lastToken();
    await makeUser(wanted);
    expect(await ev.confirmToken(token)).toEqual({ ok: false, reason: "taken" });
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).email).toBe(u.email);
    expect((await db.emailToken.findFirstOrThrow({ where: { userId: u.id } })).usedAt).toBeNull();
  });

  it("the same link used twice at once confirms only once", async () => {
    const u = await makeUser(`f${n}@example.com`);
    await ev.sendVerificationEmail(u);
    const token = lastToken();
    const results = await Promise.all([ev.confirmToken(token), ev.confirmToken(token)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("tells the old address about a change", async () => {
    await ev.notifyEmailChanged("old@example.com", "Pat");
    expect(lastTo()).toBe("old@example.com");
    expect(outbox.at(-1)).toContain("was just changed");
  });

  it("password reset: sets the password, confirms the address and signs out every device", async () => {
    const u = await makeUser(`g${n}@example.com`);
    await db.session.createMany({ data: [{ id: `s1${n}`, userId: u.id, expiresAt: new Date(Date.now() + 1e9) }, { id: `s2${n}`, userId: u.id, expiresAt: new Date(Date.now() + 1e9) }] });
    expect(await ev.sendPasswordReset(u)).toBe(true);
    expect(outbox.at(-1)).toContain("https://cardio.test/reset-password?token=");
    const token = lastToken();
    const row = await db.emailToken.findFirstOrThrow({ where: { userId: u.id, purpose: "reset" } });
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(ev.RESET_TTL_MS);

    // A reset link is not a confirm-email link, and vice versa.
    expect(await ev.checkToken(token)).toEqual({ ok: false, reason: "invalid" });
    expect(await ev.confirmToken(token)).toEqual({ ok: false, reason: "invalid" });

    expect(await ev.resetPassword(token, "new-hash")).toEqual({ ok: true, userId: u.id });
    const after = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after.passwordHash).toBe("new-hash");
    expect(after.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await db.session.count({ where: { userId: u.id } })).toBe(0);
    expect(await ev.resetPassword(token, "again")).toEqual({ ok: false, reason: "used" });
  });

  it("password reset links can't be used as email links, expire, and die when the email changes", async () => {
    const u = await makeUser(`h${n}@example.com`);
    await ev.sendVerificationEmail(u);
    expect(await ev.resetPassword(lastToken(), "x")).toEqual({ ok: false, reason: "invalid" });

    await ev.sendPasswordReset(u);
    const reset = lastToken();
    await db.user.update({ where: { id: u.id }, data: { email: `h-other${n}@example.com` } });
    expect(await ev.resetPassword(reset, "x")).toEqual({ ok: false, reason: "invalid" });

    const v = await makeUser(`i${n}@example.com`);
    await ev.sendPasswordReset(v);
    const old = lastToken();
    await db.emailToken.updateMany({ where: { userId: v.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await ev.resetPassword(old, "x")).toEqual({ ok: false, reason: "expired" });
    expect((await db.user.findUniqueOrThrow({ where: { id: v.id } })).passwordHash).toBe("x"); // unchanged
  });
});
