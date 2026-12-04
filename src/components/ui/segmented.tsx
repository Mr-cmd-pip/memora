import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Segmented controls: a short row of mutually exclusive options in one sunken track.
 * SegmentedControl is a choice (native radios: arrow keys move between options for free).
 * SegmentedNav is navigation between views of one page (links with aria-current).
 */

const track = "inline-flex rounded-lg bg-sunken p-0.5 text-sm font-medium";
const segment = "inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 transition-colors duration-150";
const selected = "bg-surface text-ink shadow-xs";
const idle = "text-muted hover:text-ink";

export function SegmentedControl<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  className,
}: {
  name: string;
  /** The question the options answer. Visually hidden: the surrounding label or heading shows it. */
  legend: string;
  options: { value: T; label: ReactNode; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <fieldset className={cn(track, className)}>
      <legend className="sr-only">{legend}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            segment,
            "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-accent",
            value === o.value ? selected : idle,
          )}
        >
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="sr-only"
          />
          {o.icon && <span className="[&_svg]:h-4 [&_svg]:w-4" aria-hidden>{o.icon}</span>}
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

export function SegmentedNav({
  label,
  items,
  className,
}: {
  label: string;
  items: { href: string; label: ReactNode; current: boolean }[];
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn(track, className)}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.current ? "page" : undefined}
          className={cn(segment, item.current ? selected : idle)}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
