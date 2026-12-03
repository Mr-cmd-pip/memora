import { clsx, type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function formatDate(date: Date | string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(date),
  );
}

export function timeAgo(date: Date | string) {
  const diff = Date.now() - new Date(date).getTime();
  const sec = Math.round(diff / 1000);
  if (sec < 45) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day < 7) return `${day}d ago`;
  return formatDate(date);
}

/** A same-site path to return to after login, or the fallback. Guards against open redirects. */
export function safeNext(next: unknown, fallback = "/dashboard") {
  if (typeof next !== "string" || next.length > 2000) return fallback;
  // Browsers strip tabs/newlines from URLs ("/\t/evil.com" becomes "//evil.com"), so reject any control character.
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

export function pluralize(n: number, word: string, plural = `${word}s`) {
  return `${n} ${n === 1 ? word : plural}`;
}
