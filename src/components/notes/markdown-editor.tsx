"use client";

import { useDeferredValue, useEffect, useRef, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  Bold,
  Code,
  CodeXml,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Strikethrough,
  Table,
} from "lucide-react";
import { LazyMarkdown } from "@/components/markdown-lazy";
import { SegmentedControl } from "@/components/ui/segmented";
import { countLabel, wordCount } from "@/lib/note-text";
import { cn } from "@/lib/utils";

type View = "write" | "split" | "preview";
export type TextSelection = { start: number; end: number; text: string };

type Edit =
  | { kind: "wrap"; before: string; after?: string; placeholder?: string }
  | { kind: "lines"; prefix: string | ((i: number) => string) }
  | { kind: "block"; text: string; select?: [number, number] };

type Tool = { label: string; icon: typeof Bold; edit: Edit; keys?: string };

/** Only syntax that remark-gfm renders. Grouped as the toolbar shows them. */
const GROUPS: { label: string; tools: Tool[] }[] = [
  {
    label: "Headings",
    tools: [
      { label: "Heading 1", icon: Heading1, edit: { kind: "lines", prefix: "# " } },
      { label: "Heading 2", icon: Heading2, edit: { kind: "lines", prefix: "## " } },
      { label: "Heading 3", icon: Heading3, edit: { kind: "lines", prefix: "### " } },
    ],
  },
  {
    label: "Text style",
    tools: [
      { label: "Bold", icon: Bold, edit: { kind: "wrap", before: "**" }, keys: "B" },
      { label: "Italic", icon: Italic, edit: { kind: "wrap", before: "_" }, keys: "I" },
      { label: "Strikethrough", icon: Strikethrough, edit: { kind: "wrap", before: "~~" } },
      { label: "Inline code", icon: Code, edit: { kind: "wrap", before: "`", placeholder: "code" }, keys: "E" },
      { label: "Link", icon: Link2, edit: { kind: "wrap", before: "[", after: "](https://)", placeholder: "link text" }, keys: "K" },
    ],
  },
  {
    label: "Blocks",
    tools: [
      { label: "Bulleted list", icon: List, edit: { kind: "lines", prefix: "- " } },
      { label: "Numbered list", icon: ListOrdered, edit: { kind: "lines", prefix: (i) => `${i + 1}. ` } },
      { label: "Checklist", icon: ListChecks, edit: { kind: "lines", prefix: "- [ ] " } },
      { label: "Quote", icon: Quote, edit: { kind: "lines", prefix: "> " } },
      { label: "Code block", icon: CodeXml, edit: { kind: "block", text: "```\ncode\n```", select: [4, 8] } },
      {
        label: "Table",
        icon: Table,
        edit: { kind: "block", text: "| Term | Meaning |\n| --- | --- |\n|  |  |", select: [2, 6] },
      },
      { label: "Divider", icon: Minus, edit: { kind: "block", text: "---" } },
    ],
  },
];
const SHORTCUTS = new Map(GROUPS.flatMap((g) => g.tools).filter((t) => t.keys).map((t) => [t.keys!.toLowerCase(), t]));
const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

/* ---------------- remembered view (per browser) */

const VIEW_KEY = "cardio_editor_view";
const viewListeners = new Set<() => void>();
function readView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    if (v === "write" || v === "split" || v === "preview") return v;
  } catch {}
  return "split";
}
function writeView(v: View) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {}
  viewListeners.forEach((l) => l());
}
const subscribeView = (l: () => void) => {
  viewListeners.add(l);
  return () => viewListeners.delete(l);
};

/**
 * Replace the textarea's selection with `text` the way typing would, so the browser's own undo
 * (Ctrl/⌘+Z) still works. Falls back to setRangeText where insertText isn't supported.
 */
function insert(el: HTMLTextAreaElement, start: number, end: number, text: string) {
  el.focus();
  el.setSelectionRange(start, end);
  // execCommand is deprecated but is still the only way to edit a textarea that keeps the undo stack.
  const ok = typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
  if (!ok) {
    el.setRangeText(text, start, end, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

export function MarkdownEditor({
  id,
  value,
  onChange,
  onSelectionChange,
  focusMode = false,
  textareaRef,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onSelectionChange?: (s: TextSelection | null) => void;
  focusMode?: boolean;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const stored = useSyncExternalStore(subscribeView, readView, () => "split" as View);
  // Focus mode is for writing: always the editor alone.
  const view: View = focusMode ? "write" : stored;
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const ref = textareaRef ?? ownRef;
  const toolbar = useRef<HTMLDivElement>(null);
  // The preview and counts trail typing slightly, so long notes never make typing lag.
  const deferred = useDeferredValue(value);
  const words = wordCount(deferred);

  function apply(tool: Tool) {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const e2 = tool.edit;
    if (e2.kind === "wrap") {
      const after = e2.after ?? e2.before;
      const selected = el.value.slice(s, e) || (e2.placeholder ?? "text");
      insert(el, s, e, e2.before + selected + after);
      el.setSelectionRange(s + e2.before.length, s + e2.before.length + selected.length);
    } else if (e2.kind === "lines") {
      const lineStart = el.value.lastIndexOf("\n", s - 1) + 1;
      const block = el.value.slice(lineStart, e);
      const replaced = block
        .split("\n")
        .map((l, i) => (typeof e2.prefix === "string" ? e2.prefix : e2.prefix(i)) + l)
        .join("\n");
      insert(el, lineStart, e, replaced);
      el.setSelectionRange(lineStart, lineStart + replaced.length);
    } else {
      // Blocks go on their own lines.
      const before = s > 0 && el.value[s - 1] !== "\n" ? "\n\n" : s > 1 && el.value[s - 2] !== "\n" ? "\n" : "";
      const after = el.value[e] && el.value[e] !== "\n" ? "\n\n" : "\n";
      insert(el, s, e, before + e2.text + after);
      const at = s + before.length;
      if (e2.select) el.setSelectionRange(at + e2.select[0], at + e2.select[1]);
      else el.setSelectionRange(at + e2.text.length + after.length, at + e2.text.length + after.length);
    }
    reportSelection();
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    const tool = SHORTCUTS.get(e.key.toLowerCase());
    if (tool) {
      e.preventDefault();
      apply(tool);
    }
  }

  function reportSelection() {
    const el = ref.current;
    if (!el || !onSelectionChange) return;
    const { selectionStart: start, selectionEnd: end } = el;
    onSelectionChange(end > start ? { start, end, text: el.value.slice(start, end) } : null);
  }

  // Toolbar keyboard: one Tab stop, arrows move between buttons. Native focusgroup where supported.
  useEffect(() => {
    const bar = toolbar.current;
    if (!bar || "focusGroup" in HTMLElement.prototype) return;
    const items = () => [...bar.querySelectorAll<HTMLButtonElement>("button")];
    items().forEach((b, i) => (b.tabIndex = i ? -1 : 0));
    const onFocusIn = (ev: FocusEvent) => {
      const list = items();
      if (list.includes(ev.target as HTMLButtonElement)) list.forEach((b) => (b.tabIndex = b === ev.target ? 0 : -1));
    };
    const onKey = (ev: KeyboardEvent) => {
      const list = items();
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      if (i === -1) return;
      const rtl = getComputedStyle(bar).direction === "rtl";
      const step = ev.key === "ArrowRight" ? (rtl ? -1 : 1) : ev.key === "ArrowLeft" ? (rtl ? 1 : -1) : 0;
      const next = ev.key === "Home" ? 0 : ev.key === "End" ? list.length - 1 : step ? (i + step + list.length) % list.length : -1;
      if (next === -1) return;
      ev.preventDefault();
      list[next]!.focus();
    };
    bar.addEventListener("focusin", onFocusIn);
    bar.addEventListener("keydown", onKey);
    return () => {
      bar.removeEventListener("focusin", onFocusIn);
      bar.removeEventListener("keydown", onKey);
    };
  }, [view]);

  const showEditor = view !== "preview";
  const showPreview = view !== "write";

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-xs focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15",
        focusMode && "border-transparent bg-transparent shadow-none focus-within:border-transparent focus-within:ring-0",
      )}
    >
      <div className={cn("flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/60 px-2 py-1.5", focusMode && "sticky top-0 z-10 rounded-lg border bg-canvas")}>
        {showEditor ? (
          <div
            ref={toolbar}
            role="toolbar"
            aria-label="Formatting"
            aria-controls={id}
            {...({ focusgroup: "toolbar wrap" } as Record<string, string>)}
            className="flex flex-wrap items-center gap-0.5"
          >
            {GROUPS.map((g, gi) => (
              <div key={g.label} className="flex items-center gap-0.5">
                {gi > 0 && <span role="separator" aria-orientation="vertical" className="mx-1 h-5 border-l border-line" />}
                <div role="group" aria-label={g.label} className="flex items-center gap-0.5">
                  {g.tools.map((t) => {
                    const hint = t.keys ? `${t.label} (${MOD}${t.keys})` : t.label;
                    return (
                      <button
                        key={t.label}
                        type="button"
                        // Keep the textarea's selection: don't take focus on mouse down.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => apply(t)}
                        className="toolbar-button"
                        aria-label={t.label}
                        aria-keyshortcuts={t.keys ? `${MOD === "⌘" ? "Meta" : "Control"}+${t.keys}` : undefined}
                        title={hint}
                      >
                        <t.icon className="h-4 w-4" aria-hidden />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <span className="px-1.5 text-xs text-muted">Preview</span>
        )}
        {!focusMode && (
          <SegmentedControl
            name={`${id}-view`}
            legend="Editor view"
            value={view}
            onChange={writeView}
            className="text-xs"
            options={[
              { value: "write", label: "Write" },
              { value: "split", label: "Side by side" },
              { value: "preview", label: "Preview" },
            ]}
          />
        )}
      </div>

      <div className={cn("grid flex-1", view === "split" && "lg:grid-cols-2 lg:divide-x lg:divide-line")}>
        {showEditor && (
          <textarea
            ref={ref}
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onSelect={reportSelection}
            onBlur={() => onSelectionChange && setTimeout(reportSelection, 0)}
            aria-label="Note text (Markdown)"
            placeholder={"Start writing… Markdown works: **bold**, _italic_, # headings, - lists, `code`"}
            className={cn(
              "w-full resize-y bg-transparent p-4 font-mono text-base leading-relaxed text-ink outline-none placeholder:text-muted sm:text-sm",
              focusMode ? "min-h-[70dvh] px-1 font-sans text-lg leading-8 sm:text-lg" : "min-h-[28rem]",
            )}
            spellCheck
          />
        )}
        {showPreview && (
          <div
            className={cn("min-h-[28rem] overflow-auto p-4", view === "split" && "max-lg:hidden")}
            aria-label="Preview"
            role="region"
          >
            {deferred.trim() ? <LazyMarkdown>{deferred}</LazyMarkdown> : <p className="text-sm text-muted">Nothing to preview yet.</p>}
          </div>
        )}
      </div>

      <div className={cn("flex items-center justify-between gap-3 border-t border-line px-3 py-1.5 text-xs text-muted", focusMode && "border-transparent px-1")}>
        <span className="tabular-nums">{countLabel(words)}</span>
        {!focusMode && <span className="max-sm:hidden">Markdown · {MOD}B bold · {MOD}I italic · {MOD}K link</span>}
      </div>
    </div>
  );
}
