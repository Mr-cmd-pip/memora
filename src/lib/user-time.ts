import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_TZ, TZ_COOKIE, parseTimeZone } from "./time";

/** The signed-in browser's time zone (set by <TimeZoneSync>), or UTC until it is known. */
export async function userTimeZone() {
  const raw = (await cookies()).get(TZ_COOKIE)?.value;
  return parseTimeZone(raw ? decodeURIComponent(raw) : null) ?? DEFAULT_TZ;
}
