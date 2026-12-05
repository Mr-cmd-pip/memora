import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms of Service" };

const terms: [string, string][] = [
  ["Using Card.io", "By creating an account or using Card.io you agree to these terms. If you don't agree, please don't use the service."],
  ["Your account", "Give accurate details, keep your password private, and confirm your email when asked. You're responsible for activity on your account. Tell us if you think someone else has accessed it."],
  ["Your content", "Your notes, decks and uploads belong to you. They're private unless you set them to Public or Unlisted. By making something Public or Unlisted you allow Card.io to show it to other people as you've chosen, and other students to save or copy decks as Card.io allows. You can change visibility or delete an item at any time."],
  ["What you can upload", "Only add material you made or have the right to use and share. Don't upload anything unlawful, or anything that breaks the Community guidelines."],
  ["AI features", "AI-generated flashcards, summaries and scanned-text readings can be wrong or incomplete, so check them before you rely on them. Using them sends your text or photo to the AI provider Card.io is set up with, as described in Privacy and your data. AI use is limited per hour and by an overall usage budget, so it can be unavailable at times."],
  ["Acceptable use", "Don't try to break, overload or get around the limits of Card.io, access other people's accounts or private content, or use it to harass others or send spam."],
  ["Moderation", "Card.io may remove public content that breaks these terms or the Community guidelines, and may limit or close accounts that misuse the service."],
  ["Ending your account", "You can download your data and delete your account in Settings. Deletion removes your content and can't be undone."],
  ["The service", "Card.io is provided as is, and features, limits and availability can change. We'll update this page when the terms change, and continuing to use Card.io after that means you accept the new version."],
];

export default function TermsPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-ink">Terms of Service</h1>
      <p className="mt-3 text-muted">The basic rules for using Card.io.</p>
      <dl className="mt-8 space-y-6">
        {terms.map(([t, d]) => (
          <div key={t}>
            <dt className="font-medium text-ink">{t}</dt>
            <dd className="mt-1 text-ink-soft">{d}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-10 text-sm">
        <Link href="/privacy" className="text-accent underline">Privacy and your data</Link>
        {" · "}
        <Link href="/guidelines" className="text-accent underline">Community guidelines</Link>
      </p>
    </main>
  );
}
