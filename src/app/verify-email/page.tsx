import type { Metadata } from "next";
import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
import { ConfirmEmailForm } from "@/components/auth/confirm-email-form";
import { checkToken } from "@/lib/email-verification";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Confirm email", robots: { index: false, follow: false } };

const PROBLEM = {
  invalid: { title: "This link isn't valid", body: "It may have been replaced by a newer link. Use the most recent email from Card.io, or send a new link from Settings." },
  expired: { title: "This link has expired", body: "Links work for 24 hours. Send a new one from Settings." },
  used: { title: "This link has already been used", body: "If you confirmed your email, there's nothing more to do." },
};

/*
 * Opening the link only shows a button; the address is confirmed when it's pressed. Some email
 * services open links automatically to scan them, which would otherwise use up the link.
 */
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const [check, user] = await Promise.all([checkToken(token), getCurrentUser()]);

  return (
    <AuthFrame>
        <div className="rounded-xl border border-line bg-surface p-6 shadow-md sm:p-8">
          {check.ok ? (
            <ConfirmEmailForm token={token} email={check.email} change={check.purpose === "change"} />
          ) : (
            <>
              <h1 className="text-2xl font-semibold">{PROBLEM[check.reason].title}</h1>
              <p className="mt-2 text-muted">{PROBLEM[check.reason].body}</p>
              <Link
                href={user ? "/settings" : "/login?next=/settings"}
                className="mt-6 inline-block text-sm font-medium text-accent underline underline-offset-2"
              >
                {user ? "Go to Settings" : "Log in"}
              </Link>
            </>
          )}
        </div>
      </AuthFrame>
  );
}
