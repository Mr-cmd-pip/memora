"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { resetPassword as applyResetLink, sendPasswordReset } from "@/lib/email-verification";
import { retryMessage } from "@/lib/rate-limit";
import { firstBlocked, limitDurable } from "@/lib/rate-limit-db";
import { clientIp } from "@/lib/request";
import { fieldErrors, forgotPasswordSchema, resetPasswordSchema } from "@/lib/validation";
import { log } from "@/lib/logger";

export type ForgotState = { sent?: boolean; error?: string; fieldErrors?: Record<string, string>; email?: string };

/**
 * Sends a reset link if an account uses this email. The answer and its timing are the same
 * either way (the email goes out after the response), so it can't be used to find accounts.
 */
export async function requestPasswordReset(_prev: ForgotState, formData: FormData): Promise<ForgotState> {
  const raw = String(formData.get("email") ?? "");
  const parsed = forgotPasswordSchema.safeParse({ email: raw });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), email: raw };
  const { email } = parsed.data;

  const ip = await clientIp();
  const rl = await firstBlocked([limitDurable("resetPerIp", ip), limitDurable("resetPerEmail", email)]);
  if (rl) return { error: retryMessage(rl, "Too many reset requests"), email: raw };

  after(async () => {
    const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true, email: true } });
    if (user) await sendPasswordReset(user);
    log.info("auth.password_reset_requested", { known: !!user });
  });
  return { sent: true, email };
}

export type ResetState = { error?: string; fieldErrors?: Record<string, string> };

/** Sets the new password from a reset link, then signs in on this device only. */
export async function resetPassword(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const rl = await limitDurable("emailConfirm", await clientIp());
  if (!rl.ok) return { error: retryMessage(rl) };
  const parsed = resetPasswordSchema.safeParse({
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const r = await applyResetLink(String(formData.get("token") ?? ""), await hashPassword(parsed.data.password));
  if (!r.ok) {
    return {
      error: {
        invalid: "This link isn't valid. It may have been replaced by a newer one.",
        expired: "This link has expired. Ask for a new one.",
        used: "This link has already been used.",
      }[r.reason],
    };
  }
  log.info("auth.password_reset");
  await createSession(r.userId);
  redirect("/dashboard");
}
