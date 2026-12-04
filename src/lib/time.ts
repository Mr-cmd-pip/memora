/**
 * Calendar days in the user's own time zone. The server runs in UTC, so "today", streaks and the
 * greeting would otherwise roll over at the wrong hour. Dates are compared as "YYYY-MM-DD" keys,
 * never as local midnights, so daylight-saving changes can't shift a day.
 * Safe to import on the client (no server-only APIs).
 */

export const TZ_COOKIE = "cardio_tz";
export const DEFAULT_TZ = "UTC";

/** A valid IANA time zone name, or null. */
export function parseTimeZone(value: string | null | undefined): string | null {
  if (!value || value.length > 64) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return value;
  } catch {
    return null;
  }
}

const formats = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string, kind: "date" | "hour") {
  const id = `${kind}|${tz}`;
  let f = formats.get(id);
  if (!f) {
    f =
      kind === "date"
        ? new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
        : new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" });
    formats.set(id, f);
  }
  return f;
}

/** The calendar day of an instant in a time zone, as "YYYY-MM-DD". */
export function dateKey(d: Date, tz: string) {
  return fmt(tz, "date").format(d);
}

/** The hour (0–23) of an instant in a time zone. */
export function hourIn(d: Date, tz: string) {
  return Number(fmt(tz, "hour").format(d)) % 24;
}

const keyToUtc = (key: string) => new Date(`${key}T12:00:00Z`);

/** The day `days` after (or before) a day key. */
export function shiftKey(key: string, days: number) {
  const d = keyToUtc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from key `a` to key `b`. */
export function daysBetween(a: string, b: string) {
  return Math.round((keyToUtc(b).getTime() - keyToUtc(a).getTime()) / 86400000);
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayIndex(key: string) {
  return (keyToUtc(key).getUTCDay() + 6) % 7;
}

/** Format a day key (it already is the user's day, so format it as UTC). */
export function formatKey(key: string, options: Intl.DateTimeFormatOptions) {
  return keyToUtc(key).toLocaleDateString("en", { ...options, timeZone: "UTC" });
}

export function greetingFor(hour: number) {
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
