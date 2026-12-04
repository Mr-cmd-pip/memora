"use client";

import { useId, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";

/**
 * A modal dialog on the native <dialog> element. The browser supplies the top layer, focus
 * containment, Escape and back-gesture dismissal, and focus return to whatever opened it, so there
 * is no focus trap or Escape handler here.
 *
 *   const dialog = useDialog();
 *   <Button onClick={dialog.open}>Report</Button>
 *   <Dialog control={dialog} title="Report this deck" footer={…}>…</Dialog>
 */
export function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  return {
    ref,
    open: () => ref.current?.showModal(),
    close: () => ref.current?.close(),
  };
}
export type DialogControl = { ref: RefObject<HTMLDialogElement | null>; open: () => void; close: () => void };

const sizes = { sm: "w-[min(92vw,26rem)]", md: "w-[min(92vw,32rem)]", lg: "w-[min(92vw,44rem)]" };

export function Dialog({
  control,
  title,
  description,
  children,
  footer,
  size = "sm",
  dismissible = true,
  onClose,
  className,
}: {
  control: DialogControl;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Actions, right-aligned on wider screens and stacked (primary on top) on phones. */
  footer?: ReactNode;
  size?: keyof typeof sizes;
  /** Close on a click outside the dialog as well as Escape. Turn off for forms with unsaved input. */
  dismissible?: boolean;
  onClose?: () => void;
  className?: string;
}) {
  const id = useId();
  const { ref } = control;
  return (
    <dialog
      ref={ref}
      closedby={dismissible ? "any" : "closerequest"}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-desc` : undefined}
      onClose={onClose}
      className={cn("dialog overlay m-auto max-h-[min(90dvh,48rem)] rounded-2xl p-0 text-ink", sizes[size], className)}
    >
      <div className="p-6">
        {/* A modal's title is the first heading in its own scope, so it is an h1, sized like an h2. */}
        <h1 id={`${id}-title`} className="text-lg leading-snug font-semibold">
          {title}
        </h1>
        {description && (
          <p id={`${id}-desc`} className="mt-1.5 text-sm text-muted">
            {description}
          </p>
        )}
        {children && <div className="mt-5">{children}</div>}
        {footer && <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </dialog>
  );
}
