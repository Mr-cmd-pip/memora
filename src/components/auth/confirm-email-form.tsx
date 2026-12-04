"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CheckCircle2 } from "lucide-react";
import { confirmEmail, type ConfirmState } from "@/actions/email";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";

export function ConfirmEmailForm({ token, email, change }: { token: string; email: string; change: boolean }) {
  const [state, action, pending] = useActionState<ConfirmState, FormData>(confirmEmail, {});

  if (state.done) {
    return (
      <div role="status">
        <CheckCircle2 className="h-6 w-6 text-emerald-600" aria-hidden />
        <h1 className="mt-3 text-xl font-semibold tracking-tight">{change ? "Email changed" : "Email confirmed"}</h1>
        <p className="mt-2 text-sm text-muted">
          {change ? <>Your account now uses <strong className="font-medium text-ink">{state.email}</strong>.</> : "You can now publish notes and decks."}
        </p>
        <Link
          href={state.signedIn ? "/dashboard" : "/login"}
          className="mt-6 inline-block text-sm font-medium text-accent underline underline-offset-2"
        >
          {state.signedIn ? "Go to your dashboard" : "Log in"}
        </Link>
      </div>
    );
  }

  return (
    <form action={action}>
      <h1 className="text-xl font-semibold tracking-tight">{change ? "Confirm your new email" : "Confirm your email"}</h1>
      <p className="mt-2 text-sm text-muted">
        {change ? "Use this address for your Cardio account:" : "Confirm that this address belongs to you:"}{" "}
        <strong className="font-medium break-all text-ink">{email}</strong>
      </p>
      <input type="hidden" name="token" value={token} />
      <div className="mt-6 space-y-4">
        <FormError message={state.error} />
        <Button type="submit" loading={pending} className="w-full">
          {change ? "Change email" : "Confirm email"}
        </Button>
      </div>
    </form>
  );
}
