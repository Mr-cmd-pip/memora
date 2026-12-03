import { connection } from "next/server";
import { Compass } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/logo";

export default async function NotFound() {
  // Render per request so the page gets the CSP nonce (a prerendered page can't).
  await connection();
  return (
    <main id="main" tabIndex={-1} className="flex min-h-dvh flex-col items-center justify-center px-6 text-center outline-none">
      <Logo />
      <p className="mt-10 text-sm font-medium text-accent">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">The link may be broken, or the page may have been removed or made private.</p>
      <div className="mt-6 flex gap-2">
        <ButtonLink href="/">Go home</ButtonLink>
        <ButtonLink href="/explore" variant="secondary">
          <Compass className="h-4 w-4" aria-hidden /> Explore
        </ButtonLink>
      </div>
    </main>
  );
}
