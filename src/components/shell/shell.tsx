import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { AppShell } from "./app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { Logo } from "@/components/logo";
import { ButtonLink } from "@/components/ui/button";
import { BACK, BrandMark, PageTransition } from "@/components/page-transition";
import { dueCount } from "@/lib/review";
import { isAdmin } from "@/lib/ai/config";

/** The signed-in app shell, or a light public header for visitors. */
export async function Shell({ user, children }: { user: CurrentUser | null; children: React.ReactNode }) {
  if (user) {
    const due = await dueCount(user.id);
    return (
      <ToastProvider>
        <AppShell
          user={{ id: user.id, name: user.name, username: user.username, email: user.email, avatarVersion: user.avatarVersion, dueCount: due, isAdmin: isAdmin(user), emailVerified: !!user.emailVerifiedAt }}
        >
          {children}
        </AppShell>
      </ToastProvider>
    );
  }
  return (
    <ToastProvider>
      {/* The slide must wrap the outermost new element, or React won't run it. The named header
          below is lifted out of the slide, so it stays put. */}
      <PageTransition>
      <div className="min-h-dvh">
        {/* Shares the landing header's transition name, so it stays put while the page content slides. */}
        <header className="sticky top-0 z-30 border-b border-line bg-canvas" style={{ viewTransitionName: "site-header" }}>
          <div className="mx-auto flex h-14 max-w-6xl min-[120rem]:max-w-[96rem] min-[160rem]:max-w-[112rem] items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-5">
              <Link href="/" transitionTypes={BACK} aria-label="Card.io home">
                <BrandMark>
                  <Logo />
                </BrandMark>
              </Link>
              <Link href="/explore" className="text-sm font-medium text-ink-soft hover:text-ink">
                Explore
              </Link>
            </div>
            <nav className="flex gap-1 sm:gap-2">
              <ButtonLink href="/login" variant="ghost" size="sm">Log in</ButtonLink>
              <ButtonLink href="/register" size="sm">Sign up</ButtonLink>
            </nav>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl min-[120rem]:max-w-[96rem] min-[160rem]:max-w-[112rem] px-4 py-6 outline-none sm:px-6 lg:py-10">{children}</main>
      </div>
      </PageTransition>
    </ToastProvider>
  );
}
