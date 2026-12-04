"use client";

import { useState, type ReactNode } from "react";
import { Button } from "./button";
import { Dialog, useDialog } from "./dialog";

/** A button that opens a modal asking the user to confirm a destructive action. */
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
  const dialog = useDialog();
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      dialog.close();
    }
  }

  return (
    <>
      <Button variant={variant} size={size} className={className} aria-label={ariaLabel} onClick={dialog.open}>
        {children}
      </Button>
      <ConfirmDialog
        control={dialog}
        title={title}
        description={description}
        confirmLabel={confirmLabel}
        busy={busy}
        onConfirm={confirm}
      />
    </>
  );
}

/** The confirmation itself, for callers that open it from elsewhere (a menu item, a shortcut). */
export function ConfirmDialog({
  control,
  title,
  description,
  confirmLabel = "Delete",
  busy,
  onConfirm,
}: {
  control: ReturnType<typeof useDialog>;
  title: string;
  description?: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      control={control}
      title={title}
      description={description}
      footer={
        <>
          {/* Focus starts on the safe choice, so a stray Enter doesn't delete anything. */}
          <Button variant="secondary" onClick={control.close} disabled={busy} autoFocus>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
