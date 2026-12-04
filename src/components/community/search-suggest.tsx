"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { BookOpenText, Hash, Layers, Tag, UserRound } from "lucide-react";
import type { Suggestion } from "@/lib/explore";
import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 180;

function hrefFor(s: Suggestion) {
  switch (s.type) {
    case "item":
      return s.kind === "note" ? `/n/${s.id}` : `/d/${s.id}`;
    case "subject":
      return `/explore?subject=${encodeURIComponent(s.label)}`;
    case "tag":
      return `/explore?tag=${encodeURIComponent(s.label)}`;
    case "creator":
      return `/u/${s.username}`;
  }
}

function IconFor({ s }: { s: Suggestion }) {
  const c = "h-4 w-4 shrink-0 text-muted";
  if (s.type === "item") return s.kind === "note" ? <BookOpenText className={c} aria-hidden /> : <Layers className={c} aria-hidden />;
  if (s.type === "subject") return <Tag className={c} aria-hidden />;
  if (s.type === "tag") return <Hash className={c} aria-hidden />;
  return <UserRound className={c} aria-hidden />;
}

/**
 * The Explore search box, with suggestions as you type (titles, subjects, tags, creators).
 * An ARIA combobox: arrow keys move through suggestions, Enter opens the highlighted one (or
 * searches, when none is highlighted), Escape closes the list. It's a plain input inside the
 * GET search form, so searching works the same without JavaScript.
 */
export function SearchSuggest({
  name,
  defaultValue,
  placeholder,
  className,
  icon,
}: {
  name: string;
  defaultValue?: string;
  placeholder?: string;
  className?: string;
  /** Drawn over the input's left padding (after the input, so the input's background doesn't hide it). */
  icon?: React.ReactNode;
}) {
  const router = useRouter();
  const id = useId();
  const listId = `${id}-list`;
  const [value, setValue] = useState(defaultValue ?? "");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const abort = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => {
    clearTimeout(timer.current);
    abort.current?.abort();
  }, []);

  function lookup(q: string) {
    clearTimeout(timer.current);
    abort.current?.abort();
    if (q.trim().length < 2) {
      setItems([]);
      setOpen(false);
      return;
    }
    timer.current = setTimeout(async () => {
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        const res = await fetch(`/api/explore/suggest?q=${encodeURIComponent(q.trim())}`, { signal: ctrl.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions: Suggestion[] };
        setItems(data.suggestions);
        setActive(-1);
        setOpen(data.suggestions.length > 0);
      } catch {
        // Aborted by newer typing, or offline: the plain search still works.
      }
    }, DEBOUNCE_MS);
  }

  function choose(s: Suggestion) {
    setOpen(false);
    router.push(hrefFor(s));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!items.length) return;
      e.preventDefault();
      setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => {
        const n = a + step;
        return n < -1 ? items.length - 1 : n >= items.length ? -1 : n;
      });
    } else if (e.key === "Enter" && open && active >= 0 && items[active]) {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  }

  const expanded = open && items.length > 0;
  return (
    <div className={cn("relative", className)}>
      <input
        id={`${id}-input`}
        name={name}
        type="search"
        role="combobox"
        aria-label="Search"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={expanded && active >= 0 ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          setValue(e.target.value);
          lookup(e.target.value);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => items.length > 0 && setOpen(true)}
        onBlur={() => setOpen(false)}
        className={cn(inputClass, "h-10 pl-9")}
      />
      {icon}
      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-30 mt-1 max-h-[min(24rem,60vh)] overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-lg"
      >
        {items.map((s, i) => (
          <li
            key={`${s.type}:${s.type === "item" ? s.id : s.label}`}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            // mousedown, not click: the input's blur would close the list before a click lands.
            onMouseDown={(e) => {
              e.preventDefault();
              choose(s);
            }}
            onMouseMove={() => setActive(i)}
            className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm", i === active ? "bg-accent-soft" : "")}
          >
            <IconFor s={s} />
            <span className="min-w-0 flex-1 truncate text-ink">{s.type === "tag" ? `#${s.label}` : s.label}</span>
            <span className="shrink-0 text-xs text-muted">{s.detail}</span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">
        {expanded ? `${items.length} suggestion${items.length === 1 ? "" : "s"}. Use the arrow keys to choose one.` : ""}
      </p>
    </div>
  );
}
