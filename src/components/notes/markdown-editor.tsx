"use client";

import { useRef, useState } from "react";
import { Bold, Code, Heading2, Italic, Link2, List, ListOrdered, Quote } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { cn } from "@/lib/utils";

type Mode = "write" | "preview" | "split";

type Tool = {
  label: string;
  icon: typeof Bold;
  wrap?: [before: string, after?: string, placeholder?: string];
  prefix?: string;
};

const TOOLS: Tool[] = [
  { label: "Bold", icon: Bold, wrap: ["**"] },
  { label: "Italic", icon: Italic, wrap: ["_"] },
  { label: "Heading", icon: Heading2, prefix: "## " },
  { label: "Bulleted list", icon: List, prefix: "- " },
  { label: "Numbered list", icon: ListOrdered, prefix: "numbered" },
  { label: "Quote", icon: Quote, prefix: "> " },
  { label: "Inline code", icon: Code, wrap: ["`", "`", "code"] },
  { label: "Link", icon: Link2, wrap: ["[", "](https://)", "link text"] },
];

export function MarkdownEditor({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("write");
  const ref = useRef<HTMLTextAreaElement>(null);

  function wrap(before: string, after = before, placeholder = "text") {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const selected = value.slice(s, e) || placeholder;
    const next = value.slice(0, s) + before + selected + after + value.slice(e);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + before.length, s + before.length + selected.length);
    });
  }

  function prefixLines(prefix: string | ((i: number) => string)) {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const lineStart = value.lastIndexOf("\n", s - 1) + 1;
    const block = value.slice(lineStart, e);
    const lines = block.split("\n").map((l, i) => (typeof prefix === "string" ? prefix : prefix(i)) + l);
    const replaced = lines.join("\n");
    onChange(value.slice(0, lineStart) + replaced + value.slice(e));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + replaced.length);
    });
  }

  function apply(tool: Tool) {
    if (tool.wrap) wrap(...tool.wrap);
    else if (tool.prefix === "numbered") prefixLines((i) => `${i + 1}. `);
    else if (tool.prefix) prefixLines(tool.prefix);
  }

  const showEditor = mode !== "preview";
  const showPreview = mode !== "write";

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-stone-50/60 px-2 py-1.5">
        <div className={cn("flex flex-wrap items-center gap-0.5", !showEditor && "invisible")} role="toolbar" aria-label="Formatting">
          {TOOLS.map((t) => (
            <button
              key={t.label}
              type="button"
              onClick={() => apply(t)}
              className="rounded-md p-1.5 text-stone-500 hover:bg-stone-200/60 hover:text-ink"
              aria-label={t.label}
              title={t.label}
              tabIndex={showEditor ? 0 : -1}
            >
              <t.icon className="h-4 w-4" />
            </button>
          ))}
        </div>
        <div className="flex shrink-0 rounded-lg bg-stone-100 p-0.5 text-xs font-medium" role="tablist" aria-label="Editor view">
          {(["write", "preview", "split"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "rounded-md px-2.5 py-1 capitalize transition-colors",
                m === "split" && "hidden lg:block",
                mode === m ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink",
              )}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className={cn("grid", mode === "split" && "lg:grid-cols-2 lg:divide-x lg:divide-line")}>
        {showEditor && (
          <textarea
            ref={ref}
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={"Start writing… Markdown is supported: **bold**, _italic_, # headings, - lists, `code`"}
            className="min-h-[24rem] w-full resize-y bg-transparent p-4 font-mono text-sm leading-relaxed text-ink outline-none placeholder:text-stone-400"
            spellCheck
          />
        )}
        {showPreview && (
          <div className="min-h-[24rem] overflow-auto p-4">
            {value.trim() ? (
              <Markdown>{value}</Markdown>
            ) : (
              <p className="text-sm text-muted">Nothing to preview yet.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
