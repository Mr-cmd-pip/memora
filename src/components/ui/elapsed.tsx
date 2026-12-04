"use client";

import { useEffect, useState } from "react";

/**
 * "0:12 elapsed" for a long request (AI generation, text extraction) whose progress can't be
 * measured, so a slow wait still visibly moves. Only this small component re-renders each second,
 * and it's hidden from screen readers so the surrounding status isn't announced every tick.
 */
export function Elapsed({ className }: { className?: string }) {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.floor((now - start) / 1000);
  return (
    <span className={className} aria-hidden>
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")} elapsed
    </span>
  );
}
