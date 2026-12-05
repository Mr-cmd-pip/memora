import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildAccountExport } from "@/lib/account-export";
import { limit, retryMessage } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const text = (body: string, status: number) => new NextResponse(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Download all of the signed-in user's data as one JSON file. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return text("Please log in again.", 401);
  const rl = limit("accountExport", user.id);
  if (!rl.ok) return text(retryMessage(rl, "You're exporting too often"), 429);

  const data = await buildAccountExport(user.id);
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="cardio-data-${day}.json"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
