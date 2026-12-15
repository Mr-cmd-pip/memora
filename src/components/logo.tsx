import { cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";

/**
 * The Memora mark: an M knocked out of a flashcard, with a second card behind it.
 * Same geometry as public/brand/memora-icon.svg; colours follow the theme.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8", className)} aria-hidden>
      <path d="M15 15A10 10 0 0 1 25 5H49A10 10 0 0 1 59 15V39A10 10 0 0 1 49 49" fill="none" className="stroke-accent" strokeWidth="3.5" />
      <path
        fillRule="evenodd"
        className="fill-accent"
        d="M15 15H39A10 10 0 0 1 49 25V49A10 10 0 0 1 39 59H15A10 10 0 0 1 5 49V25A10 10 0 0 1 15 15ZM14.5 48V26H20.5L27 38.5L33.5 26H39.5V48H33.5V37L28.5 45.5H25.5L20.5 37V48Z"
      />
    </svg>
  );
}

const logoSizes = { sm: "text-base", md: "text-lg", lg: "text-xl" };

export function Logo({ size = "md", className }: { size?: keyof typeof logoSizes; className?: string }) {
  return (
    <span className={cn("touch-target inline-flex items-center gap-2 font-display font-semibold tracking-tight text-ink", logoSizes[size], className)}>
      <LogoMark />
      {/* Below 352px the wordmark would push the header controls off screen; the mark stays and the name stays for screen readers. */}
      <span className="max-[22rem]:sr-only">{BRAND.name}</span>
    </span>
  );
}
