import { SearchX } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <SearchX className="h-8 w-8 text-muted" aria-hidden />
      <h1 className="mt-3 text-lg font-semibold">Not found</h1>
      <p className="mt-1 max-w-sm text-sm text-muted">
        This page doesn&apos;t exist, or you don&apos;t have access to it.
      </p>
      <ButtonLink href="/dashboard" variant="secondary" className="mt-6">Back to dashboard</ButtonLink>
    </div>
  );
}
