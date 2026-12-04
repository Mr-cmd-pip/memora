import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { ResetPasswordForm } from "@/components/auth/password-reset-forms";
import { checkToken } from "@/lib/email-verification";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false, follow: false } };

const PROBLEM = {
  invalid: { title: "This link isn't valid", body: "It may have been replaced by a newer link. Use the most recent email from Cardio, or ask for a new link." },
  expired: { title: "This link has expired", body: "Reset links work for 1 hour. Ask for a new one." },
  used: { title: "This link has already been used", body: "If you've already chosen a new password, log in with it." },
};

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const check = await checkToken(token, ["reset"]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-12">
      <Link href="/" className="mb-8" aria-label="Cardio home">
        <Logo className="text-lg" />
      </Link>
      <main id="main" tabIndex={-1} className="w-full max-w-sm outline-none">
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
          {check.ok ? (
            <ResetPasswordForm token={token} email={check.email} />
          ) : (
            <>
              <h1 className="text-xl font-semibold tracking-tight">{PROBLEM[check.reason].title}</h1>
              <p className="mt-2 text-sm text-muted">{PROBLEM[check.reason].body}</p>
              <Link href={check.reason === "used" ? "/login" : "/forgot-password"} className="mt-6 inline-block text-sm font-medium text-accent underline underline-offset-2">
                {check.reason === "used" ? "Log in" : "Ask for a new link"}
              </Link>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
