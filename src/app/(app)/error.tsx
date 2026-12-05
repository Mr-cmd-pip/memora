"use client";

import { Button, ButtonLink } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/card";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState
      headingLevel="h1"
      className="py-16"
      title="This page didn't load"
      description={
        <>
          We couldn&apos;t load this page. Try again, or head back to your dashboard.
          {error.digest && <span className="mt-2 block font-mono text-xs">Ref: {error.digest}</span>}
        </>
      }
      action={
        <>
          <Button onClick={reset}>Try again</Button>
          <ButtonLink href="/dashboard" variant="secondary">Dashboard</ButtonLink>
        </>
      }
    />
  );
}
