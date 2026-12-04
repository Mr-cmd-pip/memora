"use client";

import { useFormStatus } from "react-dom";
import { Search } from "lucide-react";
import { Button } from "./button";
import { Spinner } from "./spinner";

/**
 * The magnifier inside a search box; turns into a spinner while the search is running,
 * so there's feedback straight away even before the results area updates.
 */
export function SearchIcon() {
  const { pending } = useFormStatus();
  const place = "pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted";
  return pending ? <Spinner className={place} /> : <Search className={place} aria-hidden />;
}

/** A search form's submit button, busy while the search runs. */
export function SearchButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" loading={pending}>
      Search
    </Button>
  );
}
