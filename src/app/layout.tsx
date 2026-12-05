import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from "next/font/google";
import { cookies } from "next/headers";
import { THEME_COLOR, THEME_COOKIE, colorSchemeFor, parseTheme } from "@/lib/theme";
import { TimeZoneSync } from "@/components/time-zone-sync";
import "./globals.css";

// Text face built for legibility; display face (with its optical-size axis) for headings and card faces.
// next/font has no fallback metrics for Atkinson Hyperlegible Next, so the metric-matched
// fallback ("Atkinson Fallback") is declared by hand in globals.css.
const text = Atkinson_Hyperlegible_Next({
  variable: "--font-text",
  subsets: ["latin"],
  adjustFontFallback: false,
  fallback: ["Atkinson Fallback", "system-ui", "sans-serif"],
});
const display = Bricolage_Grotesque({ variable: "--font-display-face", subsets: ["latin"], axes: ["opsz"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL?.trim() || "https://cardio-gilt.vercel.app"),
  title: { default: "Card.io", template: "Card.io is a study workspace for students. Write notes, scan paper notes, make flashcards yourself or with AI, review them on a spaced-repetition schedule, and find decks shared by other students. · Card.io" },
  description: "Card.io is a study workspace for students. Write notes, scan paper notes, make flashcards yourself or with AI, review them on a spaced-repetition schedule, and find decks shared by other students.",
  applicationName: "Card.io",
  openGraph: { type: "website", siteName: "Card.io", title: "Card.io: notes and flashcards for students", description: "Card.io is a study workspace for students. Write notes, scan paper notes, make flashcards yourself or with AI, review them on a spaced-repetition schedule, and find decks shared by other students." },
  twitter: { card: "summary", title: "Card.io: notes and flashcards for students", description: "Card.io is a study workspace for students. Write notes, scan paper notes, make flashcards yourself or with AI, review them on a spaced-repetition schedule, and find decks shared by other students." },
};

// The colour-scheme meta carries the user's light/dark choice (see lib/theme.ts). Every page is
// already rendered per request (the CSP nonce), so reading the cookie here costs nothing extra.
export async function generateViewport(): Promise<Viewport> {
  const pref = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return {
    colorScheme: colorSchemeFor(pref),
    themeColor:
      pref === "system"
        ? [
            { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
            { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
          ]
        : THEME_COLOR[pref],
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${display.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <a
          href="#main"
          className="sr-only z-[100] rounded-md bg-accent px-3 py-2 text-sm font-medium text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        {children}
        <TimeZoneSync />
      </body>
    </html>
  );
}
