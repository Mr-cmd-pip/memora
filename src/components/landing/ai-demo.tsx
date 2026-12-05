"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Card, Skeleton } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented";

type Difficulty = "easy" | "medium" | "hard";
type Draft = { q: string; a: string; topic: string };

const NOTE = `Cellular respiration releases energy from glucose in three stages. Glycolysis happens in the cytoplasm and splits glucose into two pyruvate. The Krebs cycle runs in the mitochondrial matrix. The electron transport chain, on the inner mitochondrial membrane, makes most of the ATP, with oxygen as the final electron acceptor. Without oxygen, cells fall back on fermentation.`;

/** Prepared output: the same shape AI Studio returns (question, answer, difficulty, topic). */
const PREPARED: Record<Difficulty, Draft[]> = {
  easy: [
    { q: "Where does glycolysis take place?", a: "In the cytoplasm.", topic: "Glycolysis" },
    { q: "What does glycolysis split glucose into?", a: "Two molecules of pyruvate.", topic: "Glycolysis" },
    { q: "Which stage makes most of the cell's ATP?", a: "The electron transport chain.", topic: "Electron transport" },
    { q: "What do cells use when there is no oxygen?", a: "Fermentation.", topic: "Fermentation" },
  ],
  medium: [
    { q: "Name the three stages of cellular respiration, in order.", a: "Glycolysis, the Krebs cycle, the electron transport chain.", topic: "Overview" },
    { q: "Where in the mitochondrion does the Krebs cycle run?", a: "In the mitochondrial matrix.", topic: "Krebs cycle" },
    { q: "What role does oxygen play in respiration?", a: "It is the final electron acceptor of the electron transport chain.", topic: "Electron transport" },
    { q: "On which membrane is the electron transport chain found?", a: "The inner mitochondrial membrane.", topic: "Electron transport" },
  ],
  hard: [
    { q: "Why does respiration switch to fermentation without oxygen?", a: "With no final electron acceptor the electron transport chain stops, so cells rely on glycolysis and fermentation for ATP.", topic: "Fermentation" },
    { q: "Why does the electron transport chain produce more ATP than glycolysis?", a: "It uses the energy carried by electrons from earlier stages to drive most ATP synthesis, while glycolysis makes only a small amount directly.", topic: "Electron transport" },
    { q: "Trace glucose's carbon from the cytoplasm into the mitochondrion.", a: "Glycolysis turns glucose into pyruvate in the cytoplasm; pyruvate then enters the mitochondrial matrix to feed the Krebs cycle.", topic: "Overview" },
  ],
};

const LEVELS = [
  { value: "easy" as const, label: "Easy" },
  { value: "medium" as const, label: "Medium" },
  { value: "hard" as const, label: "Hard" },
];

/**
 * AI Studio, demonstrated with a prepared example: no request is sent. It shows the real flow:
 * choose a difficulty, generate, then review the drafts (remove what you don't want) before saving.
 */
export function AiDemo() {
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [state, setState] = useState<"idle" | "drafting" | "done">("idle");
  const [cards, setCards] = useState<Draft[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const resultsRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  function generate() {
    setState("drafting");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCards(PREPARED[difficulty]);
      setState("done");
      requestAnimationFrame(() => resultsRef.current?.focus());
    }, 900);
  }

  return (
    <div data-reveal-group className="grid gap-6 lg:grid-cols-2">
      <Card className="flex flex-col p-5">
        <p className="text-xs font-medium text-muted">Your note</p>
        <p className="mt-1 font-display text-lg font-semibold">Cellular respiration</p>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">{NOTE}</p>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-5">
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted">Difficulty</p>
            <SegmentedControl name="ai-demo-difficulty" legend="Difficulty" value={difficulty} onChange={setDifficulty} options={LEVELS} />
          </div>
          <Button onClick={generate} loading={state === "drafting"}>
            <Sparkles className="h-4 w-4" aria-hidden /> {state === "done" ? "Generate again" : "Generate flashcards"}
          </Button>
        </div>
      </Card>

      <div className="flex min-h-80 flex-col rounded-xl border border-dashed border-line-strong p-5">
        {state === "idle" && (
          <div className="landing-swap m-auto max-w-xs text-center text-sm text-muted">
            Choose a difficulty and generate. Drafts appear here for you to check before anything is saved.
          </div>
        )}
        {state === "drafting" && (
          <div className="landing-swap space-y-3" role="status">
            <span className="sr-only">Drafting cards…</span>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 rounded-lg" />
            ))}
          </div>
        )}
        {state === "done" && (
          <div className="landing-swap flex flex-1 flex-col">
            <h3 ref={resultsRef} tabIndex={-1} className="text-sm font-semibold outline-none">
              {cards.length} draft {cards.length === 1 ? "card" : "cards"} to review
            </h3>
            <ol className="mt-3 space-y-2">
              {cards.map((c, i) => (
                <li key={c.q} className="animate-fade-up rounded-lg border border-line bg-surface p-3" style={{ animationDelay: `${i * 60}ms` }}>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{c.q}</p>
                      <p className="mt-1 text-sm text-ink-soft">{c.a}</p>
                      <div className="mt-2 flex gap-1.5">
                        <Badge>{difficulty}</Badge>
                        <Badge tone="accent">{c.topic}</Badge>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="danger-ghost"
                      className="w-8 px-0"
                      aria-label={`Remove “${c.q}”`}
                      onClick={() => setCards((all) => all.filter((x) => x !== c))}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
            {cards.length === 0 && (
              <Button variant="ghost" size="sm" className="mt-3 self-start" onClick={() => setCards(PREPARED[difficulty])}>
                <RotateCcw className="h-4 w-4" aria-hidden /> Bring them back
              </Button>
            )}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
              <p className="text-xs text-muted">In the app you can also edit each card, then save them to a deck.</p>
              <ButtonLink href="/register" size="sm" variant="secondary">
                Try it on your notes
              </ButtonLink>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
