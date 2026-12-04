import Link from "next/link";
import type { ReactNode } from "react";
import { MAX_PDF_PAGES, MAX_UPLOAD_LABEL } from "@/lib/upload-limits";

/**
 * Answers are tied to what the app does today (limits come from lib/upload-limits.ts, privacy from
 * the visibility defaults in the schema). Change them when the behaviour changes.
 */
const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "What is Card.io?",
    a: "A place to keep your study notes and flashcards together. You write notes, turn them into cards (yourself or with AI Studio), and review the cards on a schedule that brings each one back just before you are likely to forget it.",
  },
  {
    q: "Is it free?",
    a: "Yes. You create a free account. AI Studio has hourly and daily limits per account, so it stays available for everyone.",
  },
  {
    q: "Do I have to use AI?",
    a: "No. You can write every card yourself. AI Studio only runs when you ask it to, and its drafts aren't saved until you review them and choose a deck.",
  },
  {
    q: "What can AI Studio read?",
    a: `Your notes, and PDF or plain-text files up to ${MAX_UPLOAD_LABEL} and ${MAX_PDF_PAGES} pages. For a long PDF you can pick a page range. It makes flashcards or a summary from whatever you choose.`,
  },
  {
    q: "Who can see my notes and decks?",
    a: "Only you. Everything is private when you create it. Sharing a note or deck is your choice, one item at a time, and you need to confirm your email address first. Public items are listed in Explore; unlisted ones open only for people you give the link to. You can make anything private again later.",
  },
  {
    q: "How does Card.io decide when to show a card?",
    a: (
      <>
        After each card you say how sure you were. Cards you knew come back after a longer gap each time; cards you missed come
        back within minutes and start again. The <a href="#review" className="font-medium text-accent hover:underline">example above</a> uses
        the same scheduler as the app.
      </>
    ),
  },
  {
    q: "Can I study decks other people have made?",
    a: (
      <>
        Yes. Published notes and decks appear in <Link href="/explore" className="font-medium text-accent hover:underline">Explore</Link>.
        You can study a deck straight away, save it for later, or copy it into your own library to edit. Copies keep a credit to
        the original author.
      </>
    ),
  },
  {
    q: "Does it work on my phone?",
    a: "Yes, in your phone's browser. There is no app to install. The study screen works with taps, and with keyboard shortcuts on a computer.",
  },
];

export function Faq() {
  return (
    <div data-reveal-group className="faq divide-y divide-line border-y border-line">
      {FAQ.map((item) => (
        <details key={item.q}>
          <summary>{item.q}</summary>
          <div className="max-w-2xl pb-5 pl-[1.625rem] text-ink-soft">{item.a}</div>
        </details>
      ))}
    </div>
  );
}
