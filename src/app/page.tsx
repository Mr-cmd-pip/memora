import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { CardDemo } from "@/components/landing/card-demo";
import { SiteNav } from "@/components/landing/site-nav";
import { AppPreview } from "@/components/landing/app-preview";
import { AiDemo } from "@/components/landing/ai-demo";
import { ScheduleDemo } from "@/components/landing/schedule-demo";
import { Faq } from "@/components/landing/faq";
import { Community, ExploreLink, Features, Pillars, SectionHeading, Workflow } from "@/components/landing/sections";
import { RATING_LABELS } from "@/lib/srs";
import { OPEN_GRAPH, SITE_DESCRIPTION } from "@/lib/site";
import { BRAND } from "@/lib/brand";
import { LandingMotion } from "@/components/landing/landing-motion";
import { FORWARD, PageTransition } from "@/components/page-transition";

export const metadata: Metadata = {
  title: { absolute: BRAND.title },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { ...OPEN_GRAPH, url: "/" },
};

const section = "mx-auto w-full max-w-6xl px-4 sm:px-6";

const RATING_EFFECTS = [
  [1, "You'll see it again in a few minutes, and it starts over."],
  [2, "It comes back later today."],
  [3, "The gap grows: a day, then a few days, then longer."],
  [4, "The gap grows faster, and keeps growing."],
] as const;

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <PageTransition>
    {/* Structured data: plain JSON, never executed, so the page's CSP doesn't apply to it. */}
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: BRAND.name,
          description: SITE_DESCRIPTION,
          url: process.env.APP_URL?.trim() || BRAND.url,
        }).replace(/</g, "\\u003c"),
      }}
    />
    <div className="landing flex min-h-dvh flex-col">
      <SiteNav />
      <LandingMotion />

      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {/* Hero: what it is, what it does for you, and one thing to do. */}
        <section
          aria-labelledby="hero-heading"
          className={`${section} hero relative isolate flex flex-col items-center gap-12 pt-12 pb-14 text-center lg:gap-14 lg:pt-20 lg:pb-20`}
        >
          {/* Soft colour behind the hero. Decorative; it drifts slower than the page as you scroll. */}
          <div className="hero-glow" aria-hidden>
            <span />
            <span />
          </div>
          <div className="hero-copy flex flex-col items-center">
            <p className="mb-4 text-xs font-medium tracking-[0.14em] text-muted uppercase">{BRAND.tagline}</p>
            <h1 id="hero-heading" className="max-w-3xl font-display text-4xl leading-[1.05] font-bold tracking-tight text-balance text-ink sm:text-5xl">
              Turn what you learn into what you remember.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-soft sm:text-xl">
              Memora is your AI-powered learning workspace. Transform notes and study materials into interactive flashcards,
              strengthen your memory through spaced repetition, and discover knowledge shared by other students.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/register" size="lg" transitionTypes={FORWARD}>
                Start Learning
              </ButtonLink>
              <ButtonLink href="#features" size="lg" variant="secondary">
                Explore Features
              </ButtonLink>
            </div>
            <p className="mt-4 text-sm text-muted">Your notes stay private unless you choose to publish them.</p>
          </div>
          <div className="hero-visual flex w-full justify-center">
            <CardDemo />
          </div>
        </section>

        <section id="features" tabIndex={-1} aria-label="What Memora does" className="scroll-mt-20 border-t border-line outline-none">
          <div className={`${section} py-12 lg:py-16`}>
            <Pillars />
            <p className="mt-8 text-center text-sm text-muted">Study smarter. Remember longer.</p>
          </div>
        </section>

        <section aria-labelledby="preview-heading" className="border-t border-line bg-surface">
          <div className={`${section} py-14 lg:py-20`}>
            <SectionHeading id="preview-heading" title="Your notes, your decks, your day's reviews">
              One place for what you&apos;re learning. The dashboard shows what&apos;s due today, and every note is a click away
              from becoming cards.
            </SectionHeading>
            <div data-reveal className="mt-10">
              <AppPreview />
            </div>
          </div>
        </section>

        <section id="how" tabIndex={-1} aria-labelledby="how-heading" className="scroll-mt-20 outline-none">
          <div className={`${section} py-14 lg:py-20`}>
            <SectionHeading id="how-heading" title="How it works">
              Four steps you repeat all term. Most days it&apos;s only the third: open Memora and review what&apos;s due.
            </SectionHeading>
            <Workflow />
          </div>
        </section>

        <section id="ai" tabIndex={-1} aria-labelledby="ai-heading" className="scroll-mt-20 outline-none border-t border-line bg-surface">
          <div className={`${section} py-14 lg:py-20`}>
            <SectionHeading id="ai-heading" title="AI Studio drafts the cards. You decide what stays.">
              Point it at a note, a file or a scan and pick a difficulty. You get draft cards to edit, remove or redo, and
              nothing is saved until you choose a deck. It can write a summary or a practice quiz too.
            </SectionHeading>
            <div className="mt-10">
              <AiDemo />
            </div>
            <p data-reveal className="mt-4 text-sm text-muted">
              This example uses prepared cards, so nothing is sent anywhere. In the app, AI Studio works from your own notes and
              files.
            </p>
          </div>
        </section>

        <section id="review" tabIndex={-1} aria-labelledby="review-heading" className="scroll-mt-20 outline-none">
          <div className={`${section} grid gap-10 py-14 lg:grid-cols-[1fr_1.25fr] lg:gap-16 lg:py-20`}>
            <div>
              <SectionHeading id="review-heading" title="Spaced repetition, without the bookkeeping">
                Reviewing a card as you&apos;re about to forget it takes less time than rereading everything. Memora keeps track
                of when that is, for every card.
              </SectionHeading>
              <dl data-reveal-group className="mt-8 space-y-3 text-sm">
                {RATING_EFFECTS.map(([r, text]) => (
                  <div key={r} className="grid grid-cols-[6.5rem_1fr] gap-3">
                    <dt className={r >= 3 ? "font-medium text-success-ink" : "font-medium text-warning-ink"}>{RATING_LABELS[r]}</dt>
                    <dd className="text-ink-soft">{text}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <ScheduleDemo />
          </div>
        </section>

        <section aria-labelledby="features-heading" className="border-t border-line">
          <div className={`${section} py-14 lg:py-20`}>
            <SectionHeading id="features-heading" title="Built for long study sessions" />
            <Features />
          </div>
        </section>

        <section id="community" tabIndex={-1} aria-labelledby="community-heading" className="scroll-mt-20 border-t border-line outline-none">
          <div className={`${section} py-14 lg:py-20`}>
            <SectionHeading id="community-heading" title="Share what you make">
              Made a good deck? Publish it, and others studying the same subject can use it. Everything starts private.
            </SectionHeading>
            <Community />
            {/* Reserve the link's line while the count loads, so the sections below don't move. */}
            <Suspense fallback={<div className="mt-6 h-6" aria-hidden />}>
              <ExploreLink />
            </Suspense>
          </div>
        </section>

        <section id="faq" tabIndex={-1} aria-labelledby="faq-heading" className="scroll-mt-20 outline-none border-t border-line bg-surface">
          <div className={`${section} grid gap-10 py-14 lg:grid-cols-[1fr_2fr] lg:py-20`}>
            <SectionHeading id="faq-heading" title="Questions" />
            <Faq />
          </div>
        </section>

        <section aria-labelledby="cta-heading" className="border-t border-line bg-surface">
          <div data-reveal-group className={`${section} flex flex-col items-center gap-5 py-16 text-center lg:py-24`}>
            <div>
              <h2 id="cta-heading" className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                Start with one note.
              </h2>
              <p className="mt-3 text-lg text-ink-soft">Write it or scan it, turn it into cards, and review them tomorrow.</p>
            </div>
            <ButtonLink href="/register" size="lg" transitionTypes={FORWARD}>
              Create a free account
            </ButtonLink>
            <p className="text-sm text-muted">Free account. Your notes stay private unless you publish them.</p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-sunken/50">
        <div className={`${section} grid gap-10 py-12 sm:grid-cols-[1.5fr_1fr_1fr]`}>
          <div>
            <Logo size="sm" />
            <p className="mt-3 max-w-xs text-sm text-muted">Notes, flashcards and scheduled reviews for students.</p>
          </div>
          <FooterLinks
            title="Product"
            links={[
              { href: "#how", label: "How it works" },
              { href: "#ai", label: "AI Studio" },
              { href: "#community", label: "Community" },
              { href: "#review", label: "Spaced repetition" },
              { href: "#faq", label: "FAQ" },
            ]}
          />
          <FooterLinks
            title="Account"
            links={[
              { href: "/register", label: "Sign up" },
              { href: "/login", label: "Log in" },
              { href: "/forgot-password", label: "Reset password" },
              { href: "/explore", label: "Explore" },
              { href: "/terms", label: "Terms of Service" },
              { href: "/privacy", label: "Privacy and your data" },
              { href: "/guidelines", label: "Community guidelines" },
            ]}
          />
        </div>
        <div className={`${section} border-t border-line py-5 text-sm text-muted`}>© 2026 Memora</div>
      </footer>
    </div>
    </PageTransition>
  );
}

function FooterLinks({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {links.map((l) => (
          <li key={l.href}>
            {l.href.startsWith("#") ? (
              <a href={l.href} className="text-muted hover:text-ink">
                {l.label}
              </a>
            ) : (
              <Link href={l.href} transitionTypes={FORWARD} className="text-muted hover:text-ink">
                {l.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
