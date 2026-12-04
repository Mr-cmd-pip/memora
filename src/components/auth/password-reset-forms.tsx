"use client";

import Link from "next/link";
import { useActionState } from "react";
import { MailCheck } from "lucide-react";
import { requestPasswordReset, resetPassword, type ForgotState, type ResetState } from "@/actions/password-reset";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<ForgotState, FormData>(requestPasswordReset, {});
  const fe = state.fieldErrors ?? {};

  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
      {state.sent ? (
        <div role="status">
          <MailCheck className="h-6 w-6 text-accent" aria-hidden />
          <h1 className="mt-3 text-xl font-semibold tracking-tight">Check your email</h1>
          <p className="mt-2 text-sm text-muted">
            If a Cardio account uses <strong className="font-medium break-all text-ink">{state.email}</strong>, we sent it a link to choose a new
            password. The link works for 1 hour.
          </p>
        </div>
      ) : (
        <>
          <h1 className="text-xl font-semibold tracking-tight">Reset your password</h1>
          <p className="mt-1 text-sm text-muted">Enter your account&apos;s email and we&apos;ll send you a link to choose a new password.</p>
          <form action={action} className="mt-6 space-y-4" noValidate>
            <FormError message={state.error} />
            <Field label="Email" htmlFor="email" error={fe.email}>
              <Input id="email" name="email" type="email" autoComplete="email" spellCheck={false} defaultValue={state.email} aria-invalid={!!fe.email} required />
            </Field>
            <Button type="submit" className="w-full" loading={pending}>
              Send reset link
            </Button>
          </form>
        </>
      )}
      <p className="mt-6 text-center text-sm text-muted">
        <Link href="/login" className="font-medium text-accent hover:underline">
          Back to log in
        </Link>
      </p>
    </div>
  );
}

export function ResetPasswordForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(resetPassword, {});
  const fe = state.fieldErrors ?? {};

  return (
    <form action={action} noValidate>
      <h1 className="text-xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-2 text-sm text-muted">
        For <strong className="font-medium break-all text-ink">{email}</strong>. This signs the account out on every other device.
      </p>
      <input type="hidden" name="token" value={token} />
      {/* Lets password managers save the new password against the right account. */}
      <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
      <div className="mt-6 space-y-4">
        <FormError message={state.error} />
        <Field label="New password" htmlFor="password" error={fe.password} hint="At least 8 characters.">
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} aria-invalid={!!fe.password} required />
        </Field>
        <Field label="Confirm new password" htmlFor="confirmPassword" error={fe.confirmPassword}>
          <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" aria-invalid={!!fe.confirmPassword} required />
        </Field>
        <Button type="submit" className="w-full" loading={pending}>
          Set new password
        </Button>
      </div>
    </form>
  );
}
