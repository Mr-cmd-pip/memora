"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { MailWarning } from "lucide-react";
import { resendVerification } from "@/actions/email";
import { Button } from "@/components/ui/button";

/** Shown on every page until the account's email address is confirmed. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm text-warning-ink sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2">
        <MailWarning className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>
          Confirm your email address to publish notes and decks. We sent a link to <strong className="font-medium">{email}</strong>.{" "}
          <Link href="/settings" className="underline underline-offset-2">Wrong address?</Link>
        </span>
      </p>
      <div className="flex shrink-0 items-center gap-3">
        <span role="status" className={status?.ok ? "text-success-ink" : "text-danger"}>
          {status?.text}
        </span>
        <Button
          size="sm"
          variant="secondary"
          loading={pending}
          disabled={status?.ok}
          onClick={() =>
            start(async () => {
              const r = await resendVerification();
              setStatus(r.ok ? { ok: true, text: "Sent. Check your inbox." } : { ok: false, text: r.error });
            })
          }
        >
          Send link again
        </Button>
      </div>
    </div>
  );
}
