"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { MailWarning } from "lucide-react";
import { resendVerification } from "@/actions/email";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Shown on every page until the account's email address is confirmed. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <Alert
      tone="warning"
      icon={<MailWarning />}
      className="mb-6"
      action={
        <>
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
        </>
      }
    >
      Confirm your email address to publish notes and decks. We sent a link to <strong className="font-medium">{email}</strong>.{" "}
      <Link href="/settings" className="underline underline-offset-2">Wrong address?</Link>
    </Alert>
  );
}
