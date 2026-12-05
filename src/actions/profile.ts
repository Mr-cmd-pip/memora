"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { destroySession, hashPassword, requireUser, revokeOtherSessions, verifyPassword } from "@/lib/auth";
import { fieldErrors, passwordChangeSchema, profileSchema } from "@/lib/validation";
import { uniqueTarget } from "@/lib/tags";
import { log } from "@/lib/logger";
import { limit, retryMessage } from "@/lib/rate-limit";
import { limitDurable } from "@/lib/rate-limit-db";
import { sendEmailChange } from "@/lib/email-verification";

export type FormState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** A new email address waiting for confirmation. */
  pendingEmail?: string;
  /** Changes on every submit so clients can react to each result. */
  at?: number;
};

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const rl = limit("profileUpdate", user.id);
  if (!rl.ok) return { error: retryMessage(rl), at: Date.now() };
  const parsed = profileSchema.safeParse({
    name: formData.get("name") ?? "",
    username: formData.get("username") ?? "",
    email: formData.get("email") ?? "",
    bio: formData.get("bio") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), at: Date.now() };

  // A new email isn't saved here: a confirmation link goes to the new address and the account
  // switches only when it's used, so nobody can take over an address they don't control.
  const { email, ...rest } = parsed.data;
  const emailChanged = email !== user.email;
  if (emailChanged) {
    if (await db.user.findUnique({ where: { email }, select: { id: true } })) {
      return { fieldErrors: { email: "That email is already in use" }, at: Date.now() };
    }
    const rlEmail = await limitDurable("emailSend", user.id);
    if (!rlEmail.ok) return { fieldErrors: { email: retryMessage(rlEmail, "Too many confirmation emails") }, at: Date.now() };
  }

  try {
    await db.user.update({ where: { id: user.id }, data: rest });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return uniqueTarget(e).includes("username")
        ? { fieldErrors: { username: "That username is taken" }, at: Date.now() }
        : { fieldErrors: { email: "That email is already in use" }, at: Date.now() };
    }
    log.error("profile.update_failed", undefined, e);
    return { error: "Could not save your profile. Please try again.", at: Date.now() };
  }
  revalidatePath("/", "layout");
  if (emailChanged) {
    const sent = await sendEmailChange(user, email);
    if (!sent) return { error: "Profile saved, but the confirmation email couldn't be sent, so your email wasn't changed. Please try again later.", at: Date.now() };
    return { ok: true, message: `Profile saved. To change your email, open the link we sent to ${email}.`, pendingEmail: email, at: Date.now() };
  }
  return { ok: true, message: "Profile updated", at: Date.now() };
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const rl = await limitDurable("passwordChange", user.id);
  if (!rl.ok) return { error: retryMessage(rl), at: Date.now() };
  const parsed = passwordChangeSchema.safeParse({
    currentPassword: formData.get("currentPassword") ?? "",
    newPassword: formData.get("newPassword") ?? "",
    confirmPassword: formData.get("confirmPassword") ?? "",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), at: Date.now() };

  const record = await db.user.findUnique({ where: { id: user.id } });
  if (!record || !(await verifyPassword(parsed.data.currentPassword, record.passwordHash))) {
    return { fieldErrors: { currentPassword: "Current password is incorrect" }, at: Date.now() };
  }
  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.newPassword) },
  });
  // Anyone signed in elsewhere with the old password is signed out.
  await revokeOtherSessions(user.id);
  return { ok: true, message: "Password changed. Other devices have been signed out.", at: Date.now() };
}

/**
 * Permanently delete the signed-in account and everything it owns. Needs the current password, so a
 * stolen session alone can't do it. Other people's copies of this user's decks keep their attribution
 * text, but with the name replaced.
 */
export async function deleteAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const rl = await limitDurable("accountDelete", user.id);
  if (!rl.ok) return { error: retryMessage(rl), at: Date.now() };
  const password = String(formData.get("password") ?? "");
  if (formData.get("confirm") !== "DELETE") return { fieldErrors: { confirm: 'Type DELETE to confirm' }, at: Date.now() };

  const record = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!record || !password || !(await verifyPassword(password, record.passwordHash))) {
    return { fieldErrors: { password: "Password is incorrect" }, at: Date.now() };
  }

  await db.$transaction([
    db.deck.updateMany({ where: { sourceAuthorId: user.id }, data: { sourceAuthorName: "a deleted account" } }),
    // Everything else the user owns (notes, decks, study history, documents, sessions...) goes with the user: those relations cascade.
    db.user.delete({ where: { id: user.id } }),
  ]);
  log.info("account.deleted");
  await destroySession();
  redirect("/login?account=deleted");
}

const AVATAR_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const AVATAR_MAX_BYTES = 300 * 1024;

/** Upload a profile picture (already resized in the browser). */
export async function updateAvatar(formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const rl = limit("avatar", user.id);
  if (!rl.ok) return { error: retryMessage(rl), at: Date.now() };
  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an image to upload", at: Date.now() };
  if (!AVATAR_TYPES.has(file.type)) return { error: "Use a JPEG, PNG or WebP image", at: Date.now() };
  if (file.size > AVATAR_MAX_BYTES) return { error: "Image is too large (max 300 KB after resizing)", at: Date.now() };

  const bytes = new Uint8Array(await file.arrayBuffer());
  // Check magic bytes so the declared type can't lie.
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isWebp = String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (!isJpeg && !isPng && !isWebp) return { error: "That file isn't a valid image", at: Date.now() };

  await db.user.update({
    where: { id: user.id },
    // avatarVersion: 0 = no picture; otherwise the upload time, which busts image caches.
    data: { avatar: bytes, avatarType: file.type, avatarVersion: Math.floor(Date.now() / 1000) },
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Profile picture updated", at: Date.now() };
}

export async function removeAvatar(): Promise<FormState> {
  const user = await requireUser();
  const rl = limit("avatar", user.id);
  if (!rl.ok) return { error: retryMessage(rl), at: Date.now() };
  await db.user.update({
    where: { id: user.id },
    data: { avatar: null, avatarType: null, avatarVersion: 0 },
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Profile picture removed", at: Date.now() };
}
