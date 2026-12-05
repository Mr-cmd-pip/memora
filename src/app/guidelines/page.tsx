import type { Metadata } from "next";
import Link from "next/link";

// DRAFT: not indexed or linked until the project owner approves the wording.
export const metadata: Metadata = { title: "Community guidelines", robots: { index: false, follow: false } };

const rules = [
  "Share study materials you made, or have the right to share.",
  "Keep public notes and decks free of personal information, harassment and spam.",
  "Give credit where it's due. Copied decks keep a link to their original author.",
  "Use Report on any public note or deck that breaks these guidelines. Reports are reviewed by Card.io's moderators, who can remove content.",
];

export default function GuidelinesPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-ink">Community guidelines</h1>
      <p className="mt-3 text-muted">Explore only works when shared materials are useful and safe for other students.</p>
      <ul className="mt-8 list-disc space-y-3 pl-5 text-ink-soft">
        {rules.map((r) => <li key={r}>{r}</li>)}
      </ul>
      <p className="mt-10 text-sm"><Link href="/explore" className="text-accent underline">Go to Explore</Link></p>
    </main>
  );
}
