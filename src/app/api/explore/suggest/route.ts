import { NextResponse, type NextRequest } from "next/server";
import { suggestions } from "@/lib/explore";
import { limit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";

export const runtime = "nodejs";

/**
 * Search suggestions for Explore: GET ?q=<at least 2 characters>. Public, listed material only.
 * A GET route (not a server action) so the browser can cancel requests that typing has overtaken.
 */
export async function GET(request: NextRequest) {
  const rl = limit("suggest", await clientIp());
  if (!rl.ok) return NextResponse.json({ suggestions: [] }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });
  const q = request.nextUrl.searchParams.get("q") ?? "";
  const list = await suggestions(q);
  // Results only change when someone publishes, so a short private cache saves repeat lookups while typing.
  return NextResponse.json({ suggestions: list }, { headers: { "Cache-Control": "private, max-age=30" } });
}
