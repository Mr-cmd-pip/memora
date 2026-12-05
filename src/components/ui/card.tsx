import Link from "next/link";
import type { ComponentProps, ComponentType, CSSProperties, ReactNode } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function Card({ className, ...rest }: ComponentProps<"div">) {
  return <div className={cn("rounded-xl border border-line bg-surface shadow-xs", className)} {...rest} />;
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "warning" | "success" | "danger";
  className?: string;
}) {
  const tones = {
    neutral: "bg-sunken text-ink-soft",
    accent: "bg-accent-soft text-accent",
    warning: "bg-warning-soft text-warning-ink ring-1 ring-inset ring-warning-line",
    success: "bg-success-soft text-success-ink",
    danger: "bg-danger-soft text-danger ring-1 ring-inset ring-danger-line",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium", tones[tone], className)}>
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl leading-tight font-semibold text-ink sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-prose text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

type StateProps = {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
};

function StatePanel({
  icon,
  title,
  description,
  action,
  className,
  frame,
  iconClass,
  headingLevel: H = "h2",
  role,
}: StateProps & { frame: string; iconClass: string; headingLevel?: "h1" | "h2" | "h3"; role?: string }) {
  return (
    <div role={role} className={cn("flex flex-col items-center justify-center rounded-xl px-6 py-12 text-center", frame, className)}>
      {icon && (
        <div className={cn("mb-4 flex h-11 w-11 items-center justify-center rounded-full [&_svg]:h-5 [&_svg]:w-5", iconClass)} aria-hidden>
          {icon}
        </div>
      )}
      <H className="text-base font-semibold text-ink">{title}</H>
      {description && <div className="mt-1 max-w-sm text-sm text-pretty text-muted">{description}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Nothing here yet: say what goes here and offer the one action that adds it. */
export function EmptyState(props: StateProps) {
  return <StatePanel {...props} frame="border border-dashed border-line-strong" iconClass="bg-sunken text-ink-soft" />;
}

/** Something failed to load or save: say what, and offer a way forward (retry, go back). */
export function ErrorState({ icon = <AlertTriangle />, headingLevel, ...props }: StateProps & { headingLevel?: "h1" | "h2" | "h3" }) {
  return (
    <StatePanel
      {...props}
      icon={icon}
      headingLevel={headingLevel}
      role="alert"
      frame="border border-danger-line bg-surface"
      iconClass="bg-danger-soft text-danger"
    />
  );
}

/** A finished task (a session completed, an email confirmed): confirm it and point to what's next. */
export function SuccessState({ icon = <CheckCircle2 />, headingLevel, ...props }: StateProps & { headingLevel?: "h1" | "h2" | "h3" }) {
  return (
    <StatePanel
      {...props}
      icon={icon}
      headingLevel={headingLevel}
      role="status"
      frame="border border-success-line bg-surface"
      iconClass="bg-success-soft text-success"
    />
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={cn("skeleton", className)} style={style} />;
}

/** A row of facts about something (counts, dates, who made it), separated by space rather than dots. */
export function MetaList({ items, size = "sm", className }: { items: ReactNode[]; size?: "sm" | "xs"; className?: string }) {
  const shown = items.filter((i) => i !== null && i !== undefined && i !== false && i !== "");
  if (!shown.length) return null;
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-muted", size === "xs" ? "text-xs" : "text-sm", className)}>
      {shown.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/** Headline numbers in one ruled strip (two columns on phones, four from lg), not separate cards. */
export function StatStrip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-surface shadow-xs lg:grid-cols-4">
      {children}
    </section>
  );
}

export function Stat({
  icon: Icon,
  label,
  value,
  sub,
  href,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
  sub?: string;
  href?: string;
}) {
  const numeric = typeof value === "number" || /^[\d.,]+( ?%| days?)?$/.test(value);
  const body = (
    <>
      <div className="flex items-center gap-2 text-sm text-muted">
        <Icon className="h-4 w-4" aria-hidden /> {label}
      </div>
      <div className={cn("mt-2 font-display font-semibold tracking-tight text-ink tabular-nums", numeric ? "text-3xl" : "text-xl leading-9")}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </>
  );
  // Cells are separated by rules (right and bottom borders), so the strip reads as one table.
  const cell =
    "block border-line p-4 sm:p-5 [&:nth-child(odd)]:border-r lg:border-r lg:last:border-r-0 [&:nth-child(-n+2)]:border-b lg:[&:nth-child(-n+2)]:border-b-0";
  return href ? (
    <Link href={href} className={cn(cell, "transition-colors hover:bg-canvas")}>
      {body}
    </Link>
  ) : (
    <div className={cell}>{body}</div>
  );
}
