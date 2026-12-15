import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

export function Section({ id, title, intro, children }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-5">
      <div>
        <h2 id={id} className="text-xl font-semibold">{title}</h2>
        {intro && <p className="mt-1 max-w-prose text-sm text-muted">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

const palette: { group: string; tokens: string[] }[] = [
  { group: "Surfaces", tokens: ["canvas", "surface", "sunken", "raised"] },
  { group: "Text", tokens: ["ink", "ink-soft", "muted", "faint"] },
  { group: "Lines", tokens: ["line", "line-strong"] },
  { group: "Brand", tokens: ["accent", "accent-hover", "accent-soft", "margin", "rule", "highlight"] },
  { group: "Danger", tokens: ["danger", "danger-soft", "danger-line"] },
  { group: "Warning", tokens: ["warning", "warning-ink", "warning-soft", "warning-line"] },
  { group: "Success", tokens: ["success", "success-ink", "success-soft", "success-line"] },
];

/** Swatches in the current scheme. Switch scheme with the control at the top of the page. */
function Palette() {
  return (
    <div className="rounded-xl border border-line bg-canvas p-5 text-ink">
      <div className="space-y-4">
        {palette.map((g) => (
          <div key={g.group}>
            <p className="mb-1.5 text-xs text-muted">{g.group}</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
              {g.tokens.map((t) => (
                <div key={t}>
                  <div className="h-10 rounded-md border border-line" style={{ background: `var(--color-${t})` }} />
                  <p className="mt-1 truncate font-mono text-2xs text-ink-soft">{t}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const typeScale = [
  { name: "Display", cls: "font-display text-4xl font-semibold tracking-tight", use: "Landing hero only" },
  { name: "Page title", cls: "font-display text-3xl font-semibold", use: "h1 on app pages (text-2xl on phones)" },
  { name: "Section", cls: "font-display text-xl font-semibold", use: "h2" },
  { name: "Subsection", cls: "font-display text-base font-semibold", use: "h3, card titles" },
  { name: "Reading", cls: "text-read", use: "Notes and long-form text" },
  { name: "Body", cls: "text-base", use: "Default UI text" },
  { name: "Small", cls: "text-sm", use: "Controls, meta, descriptions" },
  { name: "Caption", cls: "text-xs text-muted", use: "Hints, timestamps" },
];

export function Foundations() {
  return (
    <>
      <Section
        id="color"
        title="Color"
        intro="Semantic tokens only: never raw hex or Tailwind palette classes in components. Each token has a light and a dark value; all text pairs pass WCAG AA in both (npm run check:contrast)."
      >
        <Palette />
      </Section>

      <Section
        id="type"
        title="Typography"
        intro="Bricolage Grotesque for headings and card faces; Atkinson Hyperlegible Next for everything read. Headings stay modest: hierarchy comes from weight and spacing, not size."
      >
        <Card className="divide-y divide-line">
          {typeScale.map((t) => (
            <div key={t.name} className="grid gap-1 p-4 sm:grid-cols-[10rem_1fr_14rem] sm:items-baseline sm:gap-4">
              <span className="text-sm text-muted">{t.name}</span>
              <span className={t.cls}>Spaced repetition</span>
              <span className="text-xs text-muted">{t.use}</span>
            </div>
          ))}
        </Card>
      </Section>

      <Section
        id="space"
        title="Spacing, radius and elevation"
        intro="A 4px grid (Tailwind's scale). Common steps: 2 inside controls, 3–4 between related items, 6 inside cards, 8 between sections. Corners: lg for controls, xl for containers, 2xl for overlays and the study card. Shadows stay low; overlays add a 1px line so they separate in dark mode."
      >
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-5">
            <p className="mb-3 text-sm font-medium">Spacing</p>
            {[1, 2, 3, 4, 6, 8, 12].map((n) => (
              <div key={n} className="flex items-center gap-3 py-0.5">
                <span className="w-6 font-mono text-2xs text-muted">{n}</span>
                <span className="h-2.5 rounded-sm bg-accent" style={{ width: `${n * 4}px` }} />
              </div>
            ))}
          </Card>
          <Card className="p-5">
            <p className="mb-3 text-sm font-medium">Radius</p>
            <div className="grid grid-cols-3 gap-3">
              {["md", "lg", "xl", "2xl", "full"].map((r) => (
                <div key={r} className="text-center">
                  <div className="mx-auto h-12 w-12 border border-line-strong bg-sunken" style={{ borderRadius: r === "full" ? "999px" : `var(--radius-${r})` }} />
                  <p className="mt-1 font-mono text-2xs text-muted">{r}</p>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <p className="mb-3 text-sm font-medium">Elevation</p>
            <div className="grid grid-cols-3 gap-3">
              {["xs", "sm", "md", "lg", "xl"].map((s) => (
                <div key={s} className="text-center">
                  <div className="mx-auto h-12 w-12 rounded-lg bg-surface" style={{ boxShadow: `var(--shadow-${s})` }} />
                  <p className="mt-1 font-mono text-2xs text-muted">{s}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </Section>

      <Section id="card" title="The index card" intro="The brand's one signature element: a red rule under the header and blue ruled lines spaced to the text. Used for flashcard faces and the logo, nowhere else.">
        <div className="index-card flex h-44 max-w-sm flex-col rounded-xl border border-line-strong text-ink shadow-md">
          <div className="flex h-14 items-center px-5 text-xs text-muted">Biology · Question</div>
          <p className="px-5 font-display text-lg leading-8">What does the mitochondrion produce?</p>
        </div>
      </Section>
    </>
  );
}
