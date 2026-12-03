import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight text-ink", className)}>
      <span className="relative inline-flex h-7 w-7 items-center justify-center" aria-hidden>
        <span className="absolute inset-0 translate-x-0.5 -translate-y-0.5 rotate-6 rounded-md bg-accent/25" />
        <span className="relative inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent text-[13px] font-bold text-white">
          c
        </span>
      </span>
      <span>
        card<span className="text-accent">.io</span>
      </span>
    </span>
  );
}
