"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { toneStyles, type Tone } from "./alert";

/**
 * Brief feedback after an action ("Deck deleted", "Link copied"). One line, no actions beyond
 * dismiss; anything the user must act on belongs in an Alert on the page or in a Dialog.
 * Errors stay twice as long, and are announced assertively.
 */
type Kind = "success" | "error" | "info" | "warning";
type Toast = { id: number; kind: Kind; message: string };
type ToastApi = Record<Kind, (m: string) => void>;
const toneFor: Record<Kind, Tone> = { success: "success", error: "danger", info: "info", warning: "warning" };
const accentFor: Record<Kind, string> = {
  success: "border-l-success",
  error: "border-l-danger",
  info: "border-l-accent",
  warning: "border-l-warning",
};

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const push = useCallback(
    (kind: Toast["kind"], message: string) => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-3), { id, kind, message }]);
      setTimeout(() => dismiss(id), kind === "error" || kind === "warning" ? 7000 : 4000);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (m) => push("success", m),
      error: (m) => push("error", m),
      info: (m) => push("info", m),
      warning: (m) => push("warning", m),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end"
      >
        {toasts.map((t) => {
          const tone = toneStyles[toneFor[t.kind]];
          return (
            <div
              key={t.id}
              role={t.kind === "error" ? "alert" : "status"}
              className={cn(
                "overlay animate-toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border-l-4 py-3 pr-2 pl-3.5 text-sm",
                accentFor[t.kind],
              )}
            >
              <tone.Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone.icon)} aria-hidden />
              <p className="flex-1 text-ink">{t.message}</p>
              <button
                onClick={() => dismiss(t.id)}
                className="-my-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-ink"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
