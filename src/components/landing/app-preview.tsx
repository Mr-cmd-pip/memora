"use client";

import { useState } from "react";
import { BarChart3, BookOpenText, Brain, Compass, Layers, LayoutDashboard, Play, Sparkles } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { Badge, Card } from "@/components/ui/card";
import { Kbd } from "@/components/ui/kbd";
import { SegmentedControl } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";

type View = "dashboard" | "note" | "study";

const NAV = [
  { icon: LayoutDashboard, label: "Dashboard", view: "dashboard" },
  { icon: BookOpenText, label: "Notes", view: "note" },
  { icon: Layers, label: "Flashcards", view: null },
  { icon: Brain, label: "Review", view: "study" },
  { icon: Sparkles, label: "AI Studio", view: null },
  { icon: BarChart3, label: "Analytics", view: null },
  { icon: Compass, label: "Explore", view: null },
] as const;

/** A look inside the app, drawn with the app's own components and sample content. Not interactive. */
export function AppPreview() {
  const [view, setView] = useState<View>("dashboard");
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          name="preview-view"
          legend="Preview"
          value={view}
          onChange={setView}
          options={[
            { value: "dashboard", label: "Dashboard" },
            { value: "note", label: "Notes" },
            { value: "study", label: "Study" },
          ]}
        />
        <p className="text-sm text-muted">Preview with sample content</p>
      </div>

      <figure className="overflow-hidden rounded-2xl border border-line-strong bg-canvas shadow-lg">
        <div inert className="grid min-h-[26rem] select-none md:grid-cols-[12rem_1fr]" aria-hidden>
          <aside className="hidden border-r border-line bg-sunken/60 p-3 md:block">
            <div className="mb-4 flex items-center gap-2 px-1.5 pt-1 font-display text-sm font-semibold">
              <LogoMark className="h-5 w-5" /> Memora
            </div>
            <ul className="space-y-0.5 text-[0.8125rem]">
              {NAV.map((n) => {
                const active = n.view === view;
                return (
                  <li
                    key={n.label}
                    className={cn(
                      "flex h-8 items-center gap-2.5 rounded-md px-2",
                      active ? "bg-surface font-semibold text-ink shadow-xs" : "text-ink-soft",
                    )}
                  >
                    <n.icon className={cn("h-3.5 w-3.5", active ? "text-accent" : "text-muted")} />
                    {n.label}
                    {n.label === "Review" && <span className="ml-auto rounded bg-highlight px-1 text-2xs font-semibold text-on-highlight">12</span>}
                  </li>
                );
              })}
            </ul>
          </aside>
          <div key={view} className="animate-fade-up p-5 sm:p-7">
            {view === "dashboard" && <DashboardView />}
            {view === "note" && <NoteView />}
            {view === "study" && <StudyView />}
          </div>
        </div>
        <figcaption className="sr-only">
          A preview of the Memora app with sample content: the dashboard, a note, and a study session.
        </figcaption>
      </figure>
    </div>
  );
}

function DashboardView() {
  return (
    <>
      <p className="font-display text-xl font-semibold">Good evening</p>
      <Card className="mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="text-sm text-ink-soft">
          <mark className="rounded-sm bg-highlight px-1 text-on-highlight">12 cards</mark> due for review across 3 decks
        </p>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-medium text-on-accent">
          <Play className="h-3.5 w-3.5" /> Start review
        </span>
      </Card>
      <p className="mt-6 mb-2 text-sm font-semibold">Your decks</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { t: "Cell biology", s: "Biology", n: "42 cards", d: "6 due" },
          { t: "Organic reactions", s: "Chemistry", n: "28 cards", d: "4 due" },
          { t: "French verbs", s: "Languages", n: "60 cards", d: "2 due" },
        ].map((d) => (
          <Card key={d.t} className="p-4">
            <Badge tone="accent">{d.s}</Badge>
            <p className="mt-2 font-semibold">{d.t}</p>
            <p className="mt-1 text-xs text-muted">
              {d.n} <span className="ml-2">{d.d}</span>
            </p>
          </Card>
        ))}
      </div>
    </>
  );
}

function NoteView() {
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_13rem]">
      <div>
        <div className="flex gap-2">
          <Badge>Biology</Badge>
          <span className="text-xs text-muted">#cells #energy</span>
        </div>
        <p className="mt-2 font-display text-xl font-semibold">Cellular respiration</p>
        <div className="prose-note mt-3 text-sm text-ink-soft">
          <p className="font-semibold text-ink">Stages</p>
          <ol>
            <li>Glycolysis, in the cytoplasm: glucose to two pyruvate</li>
            <li>The Krebs cycle, in the mitochondrial matrix</li>
            <li>The electron transport chain, which makes most of the ATP</li>
          </ol>
          <p>
            Oxygen is the final electron acceptor. Without it, cells fall back on <strong>fermentation</strong>.
          </p>
        </div>
      </div>
      <Card className="h-fit p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-accent" /> AI Studio
        </p>
        <p className="mt-1 text-xs text-muted">Draft flashcards or a summary from this note.</p>
        <span className="mt-3 flex h-8 items-center justify-center rounded-lg border border-line-strong bg-surface text-sm font-medium">
          Generate flashcards
        </span>
      </Card>
    </div>
  );
}

function StudyView() {
  return (
    <div className="mx-auto max-w-md">
      <div className="flex justify-between text-xs text-muted">
        <span>Card 3 of 12</span>
        <span>Review</span>
      </div>
      <div className="mt-2 h-1 rounded-full bg-sunken">
        <div className="h-full w-1/4 rounded-full bg-accent" />
      </div>
      <div className="index-card mt-4 flex h-48 flex-col rounded-xl border border-line-strong shadow-md">
        <div className="flex h-14 items-center px-5 text-xs font-semibold text-muted">Question</div>
        <p className="px-5 font-display text-lg leading-8">Where does glycolysis take place?</p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-sm font-medium">
        <span className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line-strong text-ink"><span aria-hidden className="h-2 w-2 rounded-full bg-warning" />Need practice</span>
        <span className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line-strong text-ink"><span aria-hidden className="h-2 w-2 rounded-full bg-success" />Know it</span>
      </div>
      <p className="mt-3 text-center text-xs text-muted">
        <Kbd>Space</Kbd> flip <span className="mx-1" /> <Kbd>1</Kbd>–<Kbd>4</Kbd> how sure you were
      </p>
    </div>
  );
}
