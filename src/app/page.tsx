import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { CardDemo } from "@/components/landing/card-demo";

// The loop the app is built around, in order.
const steps = [
  {
    title: "Write it down",
    body: "Keep notes in Markdown, sorted by subject and tag. Drafts save as you type.",
  },
  {
    title: "Turn it into cards",
    body: "Write flashcards yourself, or have AI Studio draft them from a note or a PDF for you to edit.",
  },
  {
    title: "Review when it's due",
    body: "Each card is scheduled by how sure you were. Shaky ones come back soon, easy ones wait.",
  },
];

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <Link href="/" aria-label="Card.io home" className="rounded-md">
          <Logo />
        </Link>
        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Site">
          <ButtonLink href="/explore" variant="ghost" className="max-sm:hidden">
            Explore
          </ButtonLink>
          <ButtonLink href="/login" variant="ghost">
            Log in
          </ButtonLink>
          <ButtonLink href="/register">
            Sign up
          </ButtonLink>
        </nav>
      </header>

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-8 pb-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-16 lg:pb-24">
          <div>
            <h1 className="max-w-xl font-display text-4xl leading-[1.05] font-bold tracking-tight text-ink sm:text-5xl">
              Study from your own notes.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink-soft">
              Card.io keeps your notes and flashcards together, and tells you which cards to review each day so
              you spend your time on what you&apos;re about to forget.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/register" size="lg">
                Create a free account
              </ButtonLink>
              <ButtonLink href="/explore" size="lg" variant="secondary">
                Browse shared decks
              </ButtonLink>
            </div>
          </div>
          <div className="flex justify-center lg:justify-end">
            <CardDemo />
          </div>
        </section>

        <section aria-labelledby="how-heading" className="border-t border-line bg-surface">
          <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <h2 id="how-heading" className="font-display text-2xl font-semibold text-ink sm:text-3xl">
              How it works
            </h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-0">
              {steps.map((s, n) => (
                <li key={s.title} className="md:border-l md:border-line md:px-8 md:first:border-l-0 md:first:pl-0">
                  <span className="font-display text-4xl font-bold text-accent/40" aria-hidden>
                    {n + 1}
                  </span>
                  <h3 className="mt-2 text-lg font-semibold text-ink">{s.title}</h3>
                  <p className="mt-2 max-w-sm text-ink-soft">{s.body}</p>
                </li>
              ))}
            </ol>
            <p className="mt-12 max-w-2xl border-t border-line pt-8 text-ink-soft">
              Made something useful? Publish it. You can also{" "}
              <Link href="/explore" className="font-medium text-accent underline-offset-2 hover:underline">
                study decks and notes other people have shared
              </Link>
              , and save the ones you want to keep.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-muted sm:px-6">
          <Logo size="sm" />
          <nav className="flex gap-5" aria-label="Footer">
            <Link href="/explore" className="hover:text-ink">Explore</Link>
            <Link href="/login" className="hover:text-ink">Log in</Link>
            <Link href="/register" className="hover:text-ink">Sign up</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
