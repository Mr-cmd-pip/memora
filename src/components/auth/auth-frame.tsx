import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { BACK, BrandMark, PageTransition } from "@/components/page-transition";

/** The page around every sign-in, sign-up and email-link card. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <PageTransition>
    <div className="flex min-h-dvh flex-col items-center px-4 py-10 sm:justify-center sm:py-16">
      <Link href="/" transitionTypes={BACK} className="mb-8 rounded-md" aria-label="Card.io home">
        <BrandMark>
          <Logo size="lg" />
        </BrandMark>
      </Link>
      <main id="main" tabIndex={-1} className="w-full max-w-[26rem] outline-none">
        {children}
      </main>
    </div>
    </PageTransition>
  );
}
