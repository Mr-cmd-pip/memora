import "server-only";
import { headers } from "next/headers";

/**
 * The client's IP address, for rate limiting only.
 * Uses the right-most X-Forwarded-For entry: the one added by the closest proxy
 * (Caddy in the documented setup), which a client cannot forge. Left-most entries can be forged.
 */
export async function clientIp() {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  const ip = xff?.split(",").map((s) => s.trim()).filter(Boolean).at(-1) ?? h.get("x-real-ip");
  return ip || "unknown";
}
