"use client";

import { useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { useState } from "react";

/**
 * Asks before any photo leaves for an AI provider. Agreeing once covers the rest of this scan session.
 * Returns `ask()` (resolves true when the student agrees) and the dialog element to render.
 */
export function useAiConsent() {
  const dialog = useDialog();
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const granted = useRef(false);
  const [count, setCount] = useState(1);

  const ask = useCallback(
    (n: number) => {
      if (granted.current) return Promise.resolve(true);
      setCount(n);
      return new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        dialog.open();
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const settle = (ok: boolean) => {
    if (ok) granted.current = true;
    resolver.current?.(ok);
    resolver.current = null;
    dialog.close();
  };

  const element = (
    <Dialog
      control={dialog}
      title={`Send ${count === 1 ? "this photo" : `these ${count} photos`} to an AI provider?`}
      description="The AI reads handwriting, diagrams, equations and other languages better, but it needs the picture."
      onClose={() => {
        // Escape or a click outside counts as "no".
        resolver.current?.(false);
        resolver.current = null;
      }}
      footer={
        <>
          <Button variant="secondary" onClick={() => settle(false)}>
            Keep on this device
          </Button>
          <Button onClick={() => settle(true)}>Send for AI reading</Button>
        </>
      }
    >
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-soft">
        <li>Only the cropped page photo is sent: no location, camera details or other metadata.</li>
        <li>It goes to the AI provider this app is set up with (Google Gemini or Anthropic Claude), only to read the text.</li>
        <li>Card.io doesn&apos;t keep the photo. The text that comes back is saved only if you save it.</li>
        <li>You&apos;ll only be asked once for this scan.</li>
      </ul>
    </Dialog>
  );
  return { ask, element };
}
