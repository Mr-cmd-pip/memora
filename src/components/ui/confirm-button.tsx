"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button } from "./button";

/** A button that opens a native modal <dialog> asking the user to confirm. */
export function ConfirmButton({
  children,
  title,
  description,
  confirmLabel = "Delete",
  onConfirm,
  variant = "secondary",
  size = "md",
  className,
  "aria-label": ariaLabel,
}: {
  children: ReactNode;
  title: string;
  description?: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  variant?: "secondary" | "ghost" | "danger" | "danger-ghost";
  size?: "sm" | "md" | "icon";
  className?: string;
  "aria-label"?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      ref.current?.close();
    }
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        aria-label={ariaLabel}
        onClick={() => ref.current?.showModal()}
      >
        {children}
      </Button>
      <dialog
        ref={ref}
        closedby="any"
        className="dialog m-auto w-[min(92vw,26rem)] rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl"
      >
        <div className="p-6">
          <h2 className="text-xl font-semibold">{title}</h2>
          {description && <p className="mt-2 text-muted">{description}</p>}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => ref.current?.close()} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirm} loading={busy} autoFocus>
              {confirmLabel}
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}
