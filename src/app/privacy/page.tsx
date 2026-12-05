import type { Metadata } from "next";
import Link from "next/link";

// DRAFT: describes current behavior only. Not indexed or linked until the project owner approves it.
export const metadata: Metadata = { title: "Privacy and your data", robots: { index: false, follow: false } };

const items: [string, string][] = [
  ["What we store", "Your account details (name, email, password hash), your notes, decks, study history, and documents you upload or save from a scan."],
  ["Sign-in and cookies", "Card.io sets a session cookie (cardio_session) that keeps you signed in for up to 30 days, and a theme cookie (cardio_theme) that remembers light or dark mode."],
  ["AI features", "When you generate flashcards, summaries or read a scanned page, the text or photo is sent to the AI provider Card.io is configured with (Google Gemini or Anthropic Claude). Card.io asks before it sends a photo, and doesn't keep the photo. Text that comes back is saved only if you save it."],
  ["Camera", "The camera is used only when you choose to scan. Photos stay on your device until you send them for AI reading."],
  ["Who can see your materials", "Notes and decks are private by default. Public items appear in Explore. Unlisted items can be opened by anyone with the link. You can change visibility at any time."],
  ["Download or delete", "In Settings you can download your data and delete your account. Deleting removes your notes, decks, study history and uploaded files and can't be undone. Copies other people made of your decks stay with them, with your name removed."],
  ["Deleted notes", "Notes you delete stay in the trash for 30 days before they're removed."],
];

export default function PrivacyPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-ink">Privacy and your data</h1>
      <p className="mt-3 text-muted">How Card.io handles your information today.</p>
      <dl className="mt-8 space-y-6">
        {items.map(([t, d]) => (
          <div key={t}>
            <dt className="font-medium text-ink">{t}</dt>
            <dd className="mt-1 text-ink-soft">{d}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-10 text-sm"><Link href="/" className="text-accent underline">Back to Card.io</Link></p>
    </main>
  );
}
