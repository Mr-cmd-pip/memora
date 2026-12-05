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
    a: "A study workspace for students. You keep notes and flashcards together, add material by typing, uploading a file or scanning paper notes, and review cards on a schedule that brings each one back just before you are likely to forget it.",
  },
  {
    q: "Is it free?",
    a: "Yes. You create a free account. AI features have hourly and daily limits per account, so they stay available for everyone.",
  },
  {
    q: "How do I make flashcards?",
    a: "Create a deck and write the cards yourself, or open AI Studio, choose a note, file or scan, and it drafts cards for you to edit. Drafts aren't saved until you review them and choose a deck.",
  },
  {
    q: "Do I have to use AI?",
    a: "No. You can write every card yourself. AI only runs when you ask it to. Text recognition for uploaded photos runs on Card.io's server and doesn't use an AI provider.",
  },
  {
    q: "What files can I upload?",
    a: `PDF, Word, PowerPoint, Markdown and text files, images (PNG, JPEG, WebP) and ZIPs of them, up to ${MAX_UPLOAD_LABEL} each. PDFs can have up to ${MAX_PDF_PAGES} pages, and for a long one you can pick a page range. Text in images is read in English. Only the extracted text is kept; the file itself is discarded.`,
  },
  {
    q: "Can I scan handwritten notes with my camera?",
    a: "Yes. Scan notes lets you photograph pages, check the text it reads, and turn it into notes, flashcards or a quiz. Accuracy depends on handwriting and photo quality, so check the result. Photos are read on the server and not stored. If you choose AI reading for harder pages, the photo is sent to an AI provider, and you're asked first.",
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
        the same scheduler as the app. Quizzes don&apos;t change the schedule.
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
    a: "Yes, in your phone's browser. There is no app to install and it needs a connection. The study screen works with taps, and with keyboard shortcuts on a computer.",
  },
  {
    q: "How do I download or delete my data?",
    a: "In Settings you can download your data and delete your account. You can export notes from the Notes page, and delete any note, deck or upload from its own page.",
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
