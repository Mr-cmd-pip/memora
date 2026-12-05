"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useFocusFirstError } from "@/lib/use-focus-first-error";
import { Camera, Trash2 } from "lucide-react";
import { changePassword, removeAvatar, updateAvatar, updateProfile, type FormState, deleteAccount } from "@/actions/profile";
import { cancelEmailChange } from "@/actions/email";
import { Avatar } from "@/components/avatar";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormError, Input, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";

function useResultToast(state: FormState) {
  const toast = useToast();
  const seen = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!state.at || state.at === seen.current) return;
    seen.current = state.at;
    if (state.ok && state.message) toast.success(state.message);
  }, [state, toast]);
}

export function ProfileForm({
  user,
  emailVerified,
  pendingEmail: initialPending,
}: {
  user: { name: string; username: string; email: string; bio: string };
  emailVerified: boolean;
  pendingEmail: string | null;
}) {
  const profileRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(updateProfile, {});
  useFocusFirstError(profileRef, state);
  useResultToast(state);
  const fe = state.fieldErrors ?? {};
  const [canceled, setCanceled] = useState<string | null>(null);
  const [canceling, startCancel] = useTransition();
  const pendingEmail = state.pendingEmail ?? initialPending;
  const showPending = pendingEmail && pendingEmail !== canceled;

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-medium">Profile</h2>
      <p className="text-sm text-muted">Your name, username and bio appear on your public profile.</p>
      <form ref={profileRef} action={action} className="mt-5 space-y-4">
        <FormError message={state.error} />
        <Field label="Name" htmlFor="name" error={fe.name}>
          <Input id="name" name="name" defaultValue={user.name} autoComplete="name" maxLength={80} required aria-invalid={!!fe.name} />
        </Field>
        <Field label="Username" htmlFor="username" error={fe.username} hint="Your profile lives at /u/username.">
          <Input id="username" name="username" defaultValue={user.username} autoComplete="username" spellCheck={false} maxLength={20} required aria-invalid={!!fe.username} />
        </Field>
        <Field
          label="Email"
          htmlFor="email"
          error={fe.email}
          hint={`${emailVerified ? "Confirmed." : "Not confirmed yet."} Private, never shown to other users. A new address takes effect once you open the link we send to it.`}
        >
          <Input id="email" name="email" type="email" defaultValue={user.email} autoComplete="email" spellCheck={false} required aria-invalid={!!fe.email} />
        </Field>
        {showPending && (
          <p className="flex flex-wrap items-center gap-x-2 rounded-lg bg-canvas px-3 py-2 text-sm text-ink-soft">
            <span>
              Waiting for you to confirm <strong className="font-medium break-all">{pendingEmail}</strong>.
            </span>
            <button
              type="button"
              className="font-medium text-accent underline underline-offset-2 disabled:opacity-60"
              disabled={canceling}
              onClick={() =>
                startCancel(async () => {
                  const r = await cancelEmailChange();
                  if (r.ok) setCanceled(pendingEmail);
                })
              }
            >
              Cancel change
            </button>
          </p>
        )}
        <Field label="Bio" htmlFor="bio" error={fe.bio} hint="Optional, up to 280 characters.">
          <Textarea id="bio" name="bio" defaultValue={user.bio} maxLength={280} rows={3} placeholder="What are you studying?" />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={pending}>Save profile</Button>
        </div>
      </form>
    </Card>
  );
}

export function PasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(changePassword, {});
  useResultToast(state);
  const fe = state.fieldErrors ?? {};
  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-medium">Password</h2>
      <p className="text-sm text-muted">Use at least 8 characters.</p>
      <form ref={formRef} action={action} className="mt-5 space-y-4">
        {/* Lets password managers associate the new password with this account. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <FormError message={state.error} />
        <Field label="Current password" htmlFor="currentPassword" error={fe.currentPassword}>
          <Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required aria-invalid={!!fe.currentPassword} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="New password" htmlFor="newPassword" error={fe.newPassword}>
            <Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={8} required aria-invalid={!!fe.newPassword} />
          </Field>
          <Field label="Confirm new password" htmlFor="confirmPassword" error={fe.confirmPassword}>
            <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required aria-invalid={!!fe.confirmPassword} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="secondary" loading={pending}>Change password</Button>
        </div>
      </form>
    </Card>
  );
}

/** Resize an image to a 256px square JPEG in the browser before upload. */
async function resizeImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process image"))), "image/jpeg", 0.88),
  );
}

export function AvatarForm({ user }: { user: { id: string; name: string; avatarVersion: number } }) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(undefined);
    if (!file.type.startsWith("image/")) return setError("Choose an image file");
    if (file.size > 15 * 1024 * 1024) return setError("That image is too large (max 15 MB)");
    setBusy(true);
    try {
      const blob = await resizeImage(file);
      const fd = new FormData();
      fd.set("avatar", new File([blob], "avatar.jpg", { type: "image/jpeg" }));
      const res = await updateAvatar(fd);
      if (res.ok) toast.success(res.message ?? "Updated");
      else setError(res.error);
    } catch {
      setError("Couldn't read that image. Try a JPEG or PNG.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    try {
      const res = await removeAvatar();
      if (res.ok) toast.success(res.message ?? "Removed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-medium">Profile picture</h2>
      <p className="text-sm text-muted">Shown next to everything you publish.</p>
      <div className="mt-5 flex flex-wrap items-center gap-5">
        <Avatar user={user} size="lg" />
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            id="avatar-input"
            type="file"
            tabIndex={-1}
            aria-hidden="true"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="sr-only"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <Button variant="secondary" loading={busy} onClick={() => inputRef.current?.click()}>
            <Camera className="h-4 w-4" aria-hidden /> {user.avatarVersion > 0 ? "Change picture" : "Upload picture"}
          </Button>
          {user.avatarVersion > 0 && (
            <Button variant="danger-ghost" onClick={remove} disabled={busy}>
              <Trash2 className="h-4 w-4" aria-hidden /> Remove
            </Button>
          )}
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
    </Card>
  );
}

/** Download everything, or delete the account for good. */
export function DataForm() {
  return (
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div>
        <h2 className="font-medium">Your data</h2>
        <p className="text-sm text-muted">Download your profile, notes, decks, study history and AI Studio files as one JSON file.</p>
      </div>
      {/* A plain link: the browser downloads the file, and the route checks the session itself. */}
      <a href="/api/account/export" download className={buttonClass({ variant: "secondary" })}>
        Download my data
      </a>
    </Card>
  );
}

export function DeleteAccountForm() {
  const deleteRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(deleteAccount, {});
  useFocusFirstError(deleteRef, state);
  const fe = state.fieldErrors ?? {};
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-medium text-danger">Delete account</h2>
      <p className="text-sm text-muted">
        Permanently deletes your account, notes, decks, study history and uploaded files. It can&apos;t be undone, so download your data first. Copies other people made of your
        decks stay with them, with your name removed.
      </p>
      <details className="mt-4 group">
        <summary className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-line-strong px-3 text-sm font-medium text-danger hover:bg-danger-soft group-open:hidden">
          Delete my account…
        </summary>
        <form ref={deleteRef} action={action} className="mt-1 space-y-4">
          <FormError message={state.error} />
          <Field label="Your password" htmlFor="deletePassword" error={fe.password}>
            <Input id="deletePassword" name="password" type="password" autoComplete="current-password" required aria-invalid={!!fe.password} />
          </Field>
          <Field label="Type DELETE to confirm" htmlFor="deleteConfirm" error={fe.confirm}>
            <Input id="deleteConfirm" name="confirm" autoComplete="off" required aria-invalid={!!fe.confirm} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" variant="danger" loading={pending}>Delete my account for good</Button>
          </div>
        </form>
      </details>
    </Card>
  );
}
