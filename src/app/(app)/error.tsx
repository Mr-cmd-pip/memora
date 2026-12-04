"use client";

import { AlertTriangle } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-danger-line bg-danger-soft/50 px-6 py-16 text-center">
      <AlertTriangle className="h-8 w-8 text-danger" aria-hidden />
      <h1 className="mt-3 text-lg font-semibold">Something went wrong</h1>
      <p className="mt-1 max-w-sm text-sm text-muted">
        We couldn&apos;t load this page. Try again, or head back to your dashboard.
      </p>
      {error.digest && <p className="mt-2 font-mono text-xs text-faint">Ref: {error.digest}</p>}
      <div className="mt-6 flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/dashboard" variant="secondary">Dashboard</ButtonLink>
      </div>
    </div>
  );
}
