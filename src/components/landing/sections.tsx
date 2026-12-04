import Link from "next/link";
import type { ReactNode } from "react";
import {
  BarChart3,
  BookOpenText,
  Bookmark,
  Brain,
  Copy,
  Flag,
  Keyboard,
  Layers,
  Lock,
  Moon,
  PenLine,
  Share2,
  Sparkles,
} from "lucide-react";
import { db } from "@/lib/db";
import { PUBLIC_DECK, PUBLIC_NOTE } from "@/lib/community";
import { Badge, Card } from "@/components/ui/card";
import { FORWARD } from "@/components/page-transition";

export function SectionHeading({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="max-w-2xl">
      <h2 id={id} data-reveal className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        {title}
      </h2>
      {children && <p data-reveal className="mt-3 text-lg leading-relaxed text-ink-soft">{children}</p>}
    </div>
  );
}

// The loop the app is built around, in order.
const STEPS = [
  { icon: PenLine, title: "Write it down", body: "Keep notes in Markdown, sorted by subject and tag. They save as you type." },
  { icon: Sparkles, title: "Turn it into cards", body: "Write flashcards yourself, or let AI Studio draft them from a note or a PDF for you to check." },
  { icon: Brain, title: "Review when it's due", body: "Say how sure you were after each card. The schedule moves each card to the right day." },
  { icon: Share2, title: "Share if you like", body: "Publish a note or deck to Explore, and study what other people have shared." },
];

export function Workflow() {
  return (
    <ol data-reveal-group className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map((s, n) => (
        <li key={s.title} className="relative border-t-2 border-line pt-5">
          {/* The ruled line fills in along the loop: first step accent, the rest card lines. */}
          <span className={n === 0 ? "absolute -top-0.5 left-0 h-0.5 w-12 bg-accent" : "absolute -top-0.5 left-0 h-0.5 w-12 bg-accent/40"} aria-hidden />
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-semibold text-muted tabular-nums">{n + 1}</span>
            <s.icon className="h-4 w-4 text-accent" aria-hidden />
          </div>
          <h3 className="mt-3 text-lg font-semibold text-ink">{s.title}</h3>
          <p className="mt-1.5 text-ink-soft">{s.body}</p>
        </li>
      ))}
    </ol>
  );
}

const FEATURES = [
  { icon: BookOpenText, title: "Notes that stay readable", body: "Markdown with headings, lists, tables and code. Tags and subjects keep a term's notes together." },
  { icon: Layers, title: "Four ways to study", body: "Every card in order, shuffled, only the cards that are due, or only the ones you keep missing." },
  { icon: BarChart3, title: "Progress you can check", body: "Study streaks, accuracy over time, and how many cards are coming up this week." },
  { icon: Keyboard, title: "Fast at a keyboard", body: "Flip with Space, rate with 1 to 4, move with the arrow keys. On a phone, tap." },
  { icon: Lock, title: "Private by default", body: "Notes and decks are yours until you publish them, one at a time." },
  { icon: Moon, title: "Easy on the eyes", body: "A quiet layout for long sessions, with light and dark themes that follow your device." },
];

/** A ruled list, not a grid of feature tiles: it reads like the notes it describes. */
export function Features() {
  return (
    <dl data-reveal-group className="mt-10 grid gap-x-12 sm:grid-cols-2">
      {FEATURES.map((f) => (
        <div key={f.title} className="flex gap-4 border-t border-line py-5">
          <f.icon className="mt-1 h-5 w-5 shrink-0 text-accent" aria-hidden />
          <div>
            <dt className="font-semibold text-ink">{f.title}</dt>
            <dd className="mt-1 text-ink-soft">{f.body}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

const SHARING = [
  { icon: Share2, text: "Publish a note or deck to Explore, and switch it back to private any time." },
  { icon: Bookmark, text: "Save other people's notes and decks to come back to." },
  { icon: Copy, text: "Copy a public deck into your library to edit it. The original author stays credited." },
  { icon: Flag, text: "Report anything that shouldn't be there." },
];

/**
 * How a published deck looks in Explore. A labelled example with no likes, saves or author,
 * so it can't be mistaken for real activity.
 */
export function Community() {
  return (
    <div className="mt-10 grid items-start gap-10 lg:grid-cols-[1fr_24rem]">
      <ul data-reveal-group className="space-y-4">
        {SHARING.map((s) => (
          <li key={s.text} className="flex gap-3 text-ink-soft">
            <s.icon className="mt-1 h-4 w-4 shrink-0 text-accent" aria-hidden />
            {s.text}
          </li>
        ))}
      </ul>
      <figure data-reveal>
        <Card className="p-5" aria-hidden>
          <div className="flex items-center gap-2 text-xs text-muted">
            <Layers className="h-3.5 w-3.5" /> <span className="font-medium text-ink-soft">Deck</span>
            <span className="ml-2">24 cards</span>
          </div>
          <p className="mt-2 font-semibold text-ink">Krebs cycle, step by step</p>
          <p className="mt-1 text-sm text-muted">Each intermediate, what it becomes, and what the step releases.</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge>Science</Badge>
            <Badge tone="accent">Biology</Badge>
            <span className="text-xs text-muted">#metabolism</span>
          </div>
          <div className="mt-4 flex gap-2 border-t border-line pt-4 text-sm font-medium">
            <span className="rounded-lg bg-accent px-3 py-1.5 text-on-accent">Study</span>
            <span className="rounded-lg border border-line-strong px-3 py-1.5">Save</span>
            <span className="rounded-lg border border-line-strong px-3 py-1.5">Copy to my decks</span>
          </div>
        </Card>
        <figcaption className="mt-2 text-sm text-muted">Example of a published deck in Explore</figcaption>
      </figure>
    </div>
  );
}

/** Only point people at Explore once there is something to see there. Never breaks the page. */
export async function ExploreLink() {
  const shared = await Promise.all([db.deck.count({ where: PUBLIC_DECK }), db.note.count({ where: PUBLIC_NOTE })]).then(
    ([decks, notes]) => decks + notes,
    () => 0,
  );
  if (!shared) return null;
  return (
    <Link href="/explore" transitionTypes={FORWARD} className="mt-6 inline-flex font-medium text-accent hover:underline">
      Browse what people have shared
    </Link>
  );
}
