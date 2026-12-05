import { cloneElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** Field styling without a text size, for dense controls that set their own (admin tables). */
export const inputBaseClass =
  "w-full rounded-lg border border-faint bg-surface px-3 py-2 text-ink placeholder:text-muted " +
  "transition-[border-color,box-shadow] duration-150 hover:border-muted " +
  "focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/20 disabled:cursor-not-allowed disabled:bg-canvas disabled:opacity-70 " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/15";

/** Fields are 16px on phones so iOS doesn't zoom in when one is focused, 14px from sm up. */
export const inputClass = `${inputBaseClass} touch-target text-base sm:text-sm`;

export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  // The control is linked to its message here, once, so no field can be left unannounced:
  // a screen reader reads the error (or hint) when the field is focused.
  const messageId = error ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : undefined;
  let control = children;
  if (isValidElement(children) && (messageId || error)) {
    const props = (children as ReactElement<{ "aria-describedby"?: string; "aria-invalid"?: boolean }>).props;
    const describedBy = [props["aria-describedby"], messageId].filter(Boolean).join(" ") || undefined;
    control = cloneElement(children as ReactElement<Record<string, unknown>>, {
      "aria-describedby": describedBy,
      ...(error ? { "aria-invalid": true } : {}),
    });
  }
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {control}
      {error ? (
        <p id={`${htmlFor}-error`} className="flex items-start gap-1.5 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input className={cn(inputClass, "h-10", className)} {...rest} />;
}

export function Textarea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "min-h-20 resize-y", className)} {...rest} />;
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger-line bg-danger-soft px-3 py-2.5 text-sm text-danger">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}
