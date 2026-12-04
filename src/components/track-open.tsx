"use client";

import { useEffect } from "react";
import { recordOpen } from "@/actions/dashboard";

/** Records "recently opened" once the page is on screen, so prefetches and re-renders don't count. */
export function TrackOpen({ kind, id }: { kind: "note" | "deck"; id: string }) {
  useEffect(() => {
    void recordOpen({ kind, id }).catch(() => {});
  }, [kind, id]);
  return null;
}
