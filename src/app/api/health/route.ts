import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Liveness/readiness probe for load balancers and uptime monitors. Reveals nothing sensitive. */
export async function GET() {
  try {
    // A real table, so an empty or unmigrated database file reports unhealthy.
    await db.$queryRaw`SELECT 1 FROM "_prisma_migrations" LIMIT 1`;
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "error", database: "unreachable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
