import { cn } from "@/lib/utils";

/** A small index card (red top rule, blue ruled lines) with a second card tucked behind it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 28" className={cn("h-7 w-8", className)} aria-hidden>
      <rect x="6" y="1.5" width="24" height="17" rx="2.5" transform="rotate(8 18 10)" className="fill-accent" />
      <rect x="2" y="7" width="25" height="18" rx="2.5" className="fill-surface stroke-ink" strokeWidth="1.5" />
      <line x1="2.75" y1="11.5" x2="26.25" y2="11.5" className="stroke-margin" strokeWidth="1.5" />
      <line x1="6" y1="16" x2="23" y2="16" className="stroke-rule" strokeWidth="1.25" />
      <line x1="6" y1="20" x2="18" y2="20" className="stroke-rule" strokeWidth="1.25" />
    </svg>
  );
}

const logoSizes = { sm: "text-base", md: "text-lg", lg: "text-xl" };

export function Logo({ size = "md", className }: { size?: keyof typeof logoSizes; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-display font-bold tracking-tight text-ink", logoSizes[size], className)}>
      <LogoMark />
      <span>
        card<span className="text-accent">.io</span>
      </span>
    </span>
  );
}
