import { redirect } from "next/navigation";
import { BookOpenText, Compass, Layers, LineChart } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/logo";

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");

  const features = [
    { icon: BookOpenText, title: "Markdown notes", body: "Write with subjects and tags. Drafts save as you type." },
    { icon: Layers, title: "Flashcard decks", body: "Build decks card by card, then reorder and refine them." },
    { icon: LineChart, title: "Study mode", body: "Flip, mark what you know, and see your progress over time." },
    { icon: Compass, title: "Community", body: "Publish your materials, then discover, save and study what others share." },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex gap-2">
          <ButtonLink href="/explore" variant="ghost" className="hidden sm:inline-flex">Explore</ButtonLink>
          <ButtonLink href="/login" variant="ghost">Log in</ButtonLink>
          <ButtonLink href="/register">Get started</ButtonLink>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="outline-none mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-16">
        <p className="text-sm font-medium text-accent">Learn deliberately</p>
        <h1 className="mt-3 max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          Your notes and flashcards, in one calm place.
        </h1>
        <p className="mt-5 max-w-xl text-lg text-muted text-pretty">
          Capture what you learn, turn it into cards, and study with a focused flip-card mode that
          tracks what you know and what needs practice.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/register" size="lg">Create a free account</ButtonLink>
          <ButtonLink href="/login" size="lg" variant="secondary">I already have one</ButtonLink>
        </div>
        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="rounded-xl border border-line bg-surface p-5">
              <f.icon className="h-5 w-5 text-accent" aria-hidden />
              <h2 className="mt-3 font-medium">{f.title}</h2>
              <p className="mt-1 text-sm text-muted">{f.body}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
