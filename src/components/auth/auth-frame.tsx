import Link from "next/link";
import type { ReactNode } from "react";
import { FileText, Lock, Sparkles } from "lucide-react";
import { Logo } from "@/components/logo";
import { BACK, BrandMark, PageTransition } from "@/components/page-transition";

const POINTS = [
  { icon: FileText, title: "Notes in Markdown", body: "Clean, readable notes, saved as you type." },
  { icon: Sparkles, title: "Flashcards by hand or with AI Studio", body: "AI drafts are yours to check before anything is saved." },
  { icon: Lock, title: "Private until you publish", body: "Notes and decks are yours until you choose to share them." },
];

/**
 * The page around every sign-in, sign-up and email-link card. From lg up it is two columns: a quiet
 * brand panel (a sample index card and what the app does) beside the form. Below lg only the form
 * shows, with the logo above it. The skip link still jumps straight to the form.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <PageTransition>
      <div className="relative flex min-h-dvh flex-col lg:grid lg:grid-cols-[minmax(24rem,32rem)_1fr]">
        {/* One logo for every width (the brand mark is a named view transition, so it can't be mounted twice):
            centred above the form on small screens, over the panel's top-left corner from lg up. */}
        <header className="contents">
        <Link
          href="/"
          transitionTypes={BACK}
          className="mx-auto mt-10 block w-fit rounded-md sm:mt-16 lg:absolute lg:top-12 lg:left-12 lg:z-10 lg:m-0 xl:top-14 xl:left-14"
          aria-label="Memora home"
        >
          <BrandMark>
            <Logo size="lg" />
          </BrandMark>
        </Link>
        </header>
        <aside aria-label="About Memora" className="hidden flex-col border-r border-line bg-surface p-12 lg:flex xl:p-14">
          <div className="my-auto py-12">
            {/* A sample card: the red rule and blue lines are the app's signature, used here once. */}
            <div className="index-card h-40 w-64 -rotate-2 rounded-xl border border-line-strong shadow-md" aria-hidden>
              <p className="flex h-14 items-center px-5 text-sm font-semibold text-muted">Question</p>
              <p className="px-5 font-display text-lg leading-8 font-medium text-ink">Where does glycolysis take place?</p>
            </div>
            <p className="mt-10 font-display text-3xl leading-tight font-semibold tracking-tight text-balance text-ink">Review just in time.</p>
            <p className="mt-3 max-w-sm text-ink-soft">Memora brings each card back right before you would forget it.</p>
            <ul className="mt-8 space-y-5">
              {POINTS.map((p) => (
                <li key={p.title} className="flex gap-3">
                  <p.icon className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden />
                  <div>
                    <p className="font-medium text-ink">{p.title}</p>
                    <p className="text-sm text-muted">{p.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <div className="flex flex-1 flex-col items-center px-4 pt-8 pb-10 sm:justify-center sm:pb-16 lg:py-16">
          <main id="main" tabIndex={-1} className="w-full max-w-[26rem] outline-none lg:my-auto">
            {children}
          </main>
        </div>
      </div>
    </PageTransition>
  );
}
