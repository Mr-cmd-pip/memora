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
  ScanLine,
  Share2,
  Sparkles,
  Users,
  NotebookPen,
} from "lucide-react";
import { db } from "@/lib/db";
import { PUBLIC_DECK, PUBLIC_NOTE } from "@/lib/community";
import { Badge, Card } from "@/components/ui/card";
import { FORWARD } from "@/components/page-transition";
import { cn } from "@/lib/utils";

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
  { icon: PenLine, title: "Add your material", body: "Write notes in Markdown, upload a file, or photograph paper notes with Scan notes. Text is pulled out so you can edit it." },
  { icon: Sparkles, title: "Turn it into cards", body: "Write flashcards yourself, or let AI Studio draft them from a note, file or scan for you to check." },
  { icon: Brain, title: "Review when it's due", body: "Rate each card after you answer. The schedule brings it back on the right day, and Analytics shows your progress." },
  { icon: Share2, title: "Share if you like", body: "Publish a note or deck to Explore, and study what other students have shared." },
];

export function Workflow() {
  return (
    <div className="relative mt-10">
      {/* One ruled line runs behind the four steps, so they read as a single loop. Decorative. */}
      <div className="absolute top-5 right-10 left-10 hidden h-px bg-line-strong lg:block" aria-hidden />
      <ol data-reveal-group className="relative grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, n) => (
          <li key={s.title}>
            <span
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full border ring-4 ring-canvas",
                n === 0 ? "border-accent bg-accent text-on-accent" : "border-line-strong bg-surface text-accent",
              )}
            >
              <s.icon className="h-4 w-4" aria-hidden />
            </span>
            <h3 className="mt-4 flex items-baseline gap-2 text-lg font-semibold text-ink">
              <span className="font-display text-sm text-muted tabular-nums">{n + 1}</span>
              {s.title}
            </h3>
            <p className="mt-1.5 text-ink-soft">{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

const FEATURES = [
  { icon: BookOpenText, title: "Notes that stay readable", body: "Markdown with headings, lists, tables and code. Tags and subjects keep a term's notes together, and you can export them." },
  { icon: ScanLine, title: "Scan paper notes", body: "Photograph handwriting, a textbook page or a whiteboard. Text recognition makes it editable. Results vary with handwriting and photo quality." },
  { icon: Layers, title: "Flashcards and quizzes", body: "Study in deck order or shuffled, or only the cards that are due or hard. Quizzes include multiple choice, written answers and a mixed exam." },
  { icon: BarChart3, title: "Progress you can check", body: "Study streaks, accuracy over time, and how many cards are coming up this week." },
  { icon: Keyboard, title: "Fast at a keyboard", body: "Flip with Space, rate with 1 to 4, move with the arrow keys. On a phone, tap." },
  { icon: Lock, title: "Private by default", body: "Notes and decks are yours until you publish them, one at a time. You can download your data or delete your account in Settings." },
  { icon: Moon, title: "Light and dark", body: "A quiet layout for long sessions that follows your device, or choose a theme yourself. It works in a phone browser too." },
];

/** A ruled list, not a grid of feature tiles: it reads like the notes it describes. */
const PILLARS = [
  { icon: NotebookPen, title: "Take better notes", body: "Organize your learning materials in one place." },
  { icon: Sparkles, title: "Learn with AI", body: "Transform study materials into flashcards." },
  { icon: Brain, title: "Remember more", body: "Strengthen your memory through spaced repetition." },
  { icon: Users, title: "Learn together", body: "Discover and share community study materials." },
];

export function Pillars() {
  return (
    <ul data-reveal-group className="grid list-none gap-x-12 sm:grid-cols-2">
      {PILLARS.map((f) => (
        <li key={f.title} className="flex flex-col gap-2 py-5">
          <f.icon className="h-6 w-6 text-accent" aria-hidden />
          <h2 className="mt-1 font-semibold text-ink">{f.title}</h2>
          <p className="text-ink-soft">{f.body}</p>
        </li>
      ))}
    </ul>
  );
}

export function Features() {
  return (
    <ul data-reveal-group className="mt-10 grid list-none gap-x-12 sm:grid-cols-2">
      {FEATURES.map((f) => (
        <li key={f.title} className="flex gap-4 border-t border-line py-5">
          <f.icon className="mt-1 h-5 w-5 shrink-0 text-accent" aria-hidden />
          <div>
            <h3 className="font-semibold text-ink">{f.title}</h3>
            <p className="mt-1 text-ink-soft">{f.body}</p>
          </div>
        </li>
      ))}
    </ul>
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
