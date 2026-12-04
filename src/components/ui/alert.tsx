import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tone = "info" | "success" | "warning" | "danger";

/** Tinted surface, border, text and icon colour for each tone. Shared by Alert, Toast and the state panels. */
export const toneStyles: Record<Tone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: "border-accent/25 bg-accent-soft text-ink-soft", icon: "text-accent", Icon: Info },
  success: { box: "border-success-line bg-success-soft text-success-ink", icon: "text-success", Icon: CheckCircle2 },
  warning: { box: "border-warning-line bg-warning-soft text-warning-ink", icon: "text-warning-ink", Icon: AlertTriangle },
  danger: { box: "border-danger-line bg-danger-soft text-danger", icon: "text-danger", Icon: AlertCircle },
};

/**
 * An inline message about the page or a section of it: a notice, a result, a problem to fix.
 * Not for field errors (Field shows those) or for transient feedback (use a toast).
 * Pass `live` when the alert appears in response to something the user did, so it is announced.
 */
export function Alert({
  tone = "info",
  title,
  children,
  action,
  icon,
  live,
  className,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  /** A button or link, placed at the end on wide screens and below the text on phones. */
  action?: ReactNode;
  icon?: ReactNode;
  live?: boolean;
  className?: string;
}) {
  const t = toneStyles[tone];
  return (
    <div
      role={live ? (tone === "danger" ? "alert" : "status") : undefined}
      className={cn(
        "flex flex-col gap-3 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between",
        t.box,
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className={cn("mt-0.5 shrink-0 [&_svg]:h-4 [&_svg]:w-4", t.icon)} aria-hidden>
          {icon ?? <t.Icon />}
        </span>
        <div className="min-w-0">
          {title && <p className="font-semibold">{title}</p>}
          {children && <div className={cn(title && "mt-0.5")}>{children}</div>}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-3 sm:ml-4">{action}</div>}
    </div>
  );
}
