import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/ai/config";
import { Logo } from "@/components/logo";
import { ToastProvider } from "@/components/ui/toast";
import { Foundations } from "@/components/design-system/foundations";
import { ComponentGallery } from "@/components/design-system/components";
import { ThemeControl } from "@/components/settings/theme-control";
import { cookies } from "next/headers";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

/**
 * The living style guide: every token and component, rendered by the real code.
 * Open in development, and to admins in production. The written guide is docs/DESIGN-SYSTEM.md.
 */
export default async function DesignSystemPage() {
  if (process.env.NODE_ENV !== "development" && !isAdmin(await getCurrentUser())) notFound();
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <ToastProvider>
      <header className="border-b border-line bg-canvas">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <ThemeControl initial={theme} />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl space-y-16 px-4 py-10 outline-none sm:px-6">
        <div>
          <h1 className="text-3xl font-semibold">Card.io design system</h1>
          <p className="mt-2 max-w-prose text-muted">
            The index card and ballpoint, as tokens and components. Everything here is rendered by the same
            components the app uses. Use the switch at the top to check every part in light and dark.
          </p>
        </div>
        <Foundations />
        <ComponentGallery />
      </main>
    </ToastProvider>
  );
}
