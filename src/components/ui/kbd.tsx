import type { ReactNode } from "react";

/** A key the user can press, in keyboard hints ("Press Space to flip"). */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded-md border border-b-2 border-line-strong bg-surface px-1.5 py-px font-sans text-2xs font-semibold text-ink">
      {children}
    </kbd>
  );
}
