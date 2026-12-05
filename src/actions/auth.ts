"use server";

import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  burnPasswordCheck,
  createSession,
  destroySession,
  hashPassword,
  pruneExpiredSessions,
  verifyPassword,
} from "@/lib/auth";
import { retryMessage } from "@/lib/rate-limit";
import { limitDurable, resetDurable } from "@/lib/rate-limit-db";
import { clientIp } from "@/lib/request";
import { fieldErrors, loginSchema, registerSchema } from "@/lib/validation";
import { safeNext } from "@/lib/utils";
import { uniqueTarget } from "@/lib/tags";
import { log } from "@/lib/logger";
import { sendVerificationEmail } from "@/lib/email-verification";

export type AuthFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: { name?: string; email?: string; username?: string };
};

export async function register(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const raw = {
    name: String(formData.get("name") ?? ""),
    username: String(formData.get("username") ?? ""),
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };
  const parsed = registerSchema.safeParse(raw);
  const values = { name: raw.name, email: raw.email, username: raw.username };
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  const rl = await limitDurable("registerPerIp", await clientIp());
  if (!rl.ok) return { error: retryMessage(rl, "Too many new accounts from this network"), values };

  try {
    const user = await db.user.create({
      data: {
        name: parsed.data.name,
        username: parsed.data.username,
        email: parsed.data.email,
        passwordHash: await hashPassword(parsed.data.password),
      },
    });
    await createSession(user.id);
    // Not fatal if it fails: the app shows a banner with a "Send again" button.
    await sendVerificationEmail(user);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return uniqueTarget(e).includes("username")
        ? { fieldErrors: { username: "That username is taken" }, values }
        : { fieldErrors: { email: "An account with this email already exists" }, values };
    }
    log.error("auth.register_failed", undefined, e);
    return { error: "We couldn't create your account. Please try again in a moment.", values };
  }
  redirect(safeNext(formData.get("next")));
}

export async function login(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };
  const values = { email: raw.email };
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  // Brute-force protection: per account and per IP. The message is the same whether
  // or not the account exists, so it doesn't reveal which emails are registered.
  const ip = await clientIp();
  const checks = await Promise.all([
    limitDurable("loginPerEmailIp", `${parsed.data.email}|${ip}`),
    limitDurable("loginPerEmail", parsed.data.email),
    limitDurable("loginPerIp", ip),
  ]);
  const blocked = checks.find((c): c is { ok: false; retryAfterSec: number } => !c.ok);
  if (blocked) {
    log.warn("auth.login_rate_limited", { pair: !checks[0]!.ok, account: !checks[1]!.ok, ip: !checks[2]!.ok });
    return { error: retryMessage(blocked, "Too many sign-in attempts"), values };
  }

  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  const valid = user
    ? await verifyPassword(parsed.data.password, user.passwordHash)
    : (await burnPasswordCheck(parsed.data.password), false);

  if (!user || !valid) return { error: "Incorrect email or password", values };

  await resetDurable("loginPerEmailIp", `${parsed.data.email}|${ip}`);
  await pruneExpiredSessions();
  await createSession(user.id);
  redirect(safeNext(formData.get("next")));
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
