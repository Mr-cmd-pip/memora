"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { confirmToken, notifyEmailChanged, sendVerificationEmail } from "@/lib/email-verification";
import { retryMessage } from "@/lib/rate-limit";
import { limitDurable } from "@/lib/rate-limit-db";
import { clientIp } from "@/lib/request";
import { log } from "@/lib/logger";
import type { ActionResult } from "@/lib/validation";

/** Sends a new confirmation link for the account's current address. */
export async function resendVerification(): Promise<ActionResult> {
  const user = await requireUser();
  if (user.emailVerifiedAt) return { ok: true };
  const rl = await limitDurable("emailSend", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "Too many confirmation emails") };
  const sent = await sendVerificationEmail(user);
  return sent ? { ok: true } : { ok: false, error: "The email couldn't be sent. Please try again later." };
}

/** Cancels a pending email change (the link already sent stops working). */
export async function cancelEmailChange(): Promise<ActionResult> {
  const user = await requireUser();
  await db.emailToken.deleteMany({ where: { userId: user.id, purpose: "change", usedAt: null } });
  revalidatePath("/settings");
  return { ok: true };
}

export type ConfirmState = { done?: boolean; email?: string; error?: string; signedIn?: boolean };

/** Uses a confirmation link. Works whether or not the person is signed in. */
export async function confirmEmail(_prev: ConfirmState, formData: FormData): Promise<ConfirmState> {
  const rl = await limitDurable("emailConfirm", await clientIp());
  if (!rl.ok) return { error: retryMessage(rl) };
  const r = await confirmToken(String(formData.get("token") ?? ""));
  if (!r.ok) {
    const error = {
      invalid: "This link isn't valid. It may have been replaced by a newer one.",
      expired: "This link has expired. Send a new one from Settings.",
      used: "This link has already been used.",
      taken: "Another account started using this email address, so it can't be added to yours.",
    }[r.reason];
    return { error };
  }
  log.info("auth.email_confirmed", { purpose: r.purpose });
  if (r.purpose === "change" && r.previousEmail !== r.email) await notifyEmailChanged(r.previousEmail, r.name);
  // No revalidatePath here: it would re-render this page with the now-used link and replace the
  // success message. Signed-in pages are dynamic (0 s client cache), so they load fresh anyway.
  return { done: true, email: r.email, signedIn: !!(await getCurrentUser()) };
}
