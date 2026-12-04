import "server-only";
import { db } from "../db";

export type ProviderStats = {
  provider: string;
  requests: number;
  ok: number;
  failed: number;
  fallback: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

export type PeriodStats = {
  providers: ProviderStats[];
  totals: ProviderStats;
  cacheHits: number;
  tokensSaved: number;
  /** Share of requests answered from the cache. */
  cacheHitRate: number;
  errorsByKind: { kind: string; count: number }[];
};

export async function periodStats(since: Date): Promise<PeriodStats> {
  const rows = await db.aiUsage.groupBy({
    by: ["provider", "status", "fallback"],
    where: { createdAt: { gte: since } },
    _count: { _all: true },
    _sum: { inputTokens: true, outputTokens: true, costUsd: true, tokensSaved: true },
  });
  const by = new Map<string, ProviderStats>();
  const errors = new Map<string, number>();
  let cacheHits = 0;
  let tokensSaved = 0;
  for (const r of rows) {
    if (r.provider === "cache") {
      cacheHits += r._count._all;
      tokensSaved += r._sum.tokensSaved ?? 0;
      continue;
    }
    if (r.status === "not_configured" || r.status === "pending") continue;
    const s = by.get(r.provider) ?? { provider: r.provider, requests: 0, ok: 0, failed: 0, fallback: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
    s.requests += r._count._all;
    const ok = r.status === "ok" || r.status === "end_turn" || r.status === "done";
    if (ok) s.ok += r._count._all;
    else {
      s.failed += r._count._all;
      const kind = r.status.replace(/^error:/, "");
      errors.set(`${r.provider}: ${kind}`, (errors.get(`${r.provider}: ${kind}`) ?? 0) + r._count._all);
    }
    if (r.fallback && ok) s.fallback += r._count._all;
    s.inputTokens += r._sum.inputTokens ?? 0;
    s.outputTokens += r._sum.outputTokens ?? 0;
    s.costUsd += r._sum.costUsd ?? 0;
    by.set(r.provider, s);
  }
  const providers = [...by.values()].sort((a, b) => b.requests - a.requests);
  const totals = providers.reduce(
    (t, s) => ({
      ...t,
      requests: t.requests + s.requests,
      ok: t.ok + s.ok,
      failed: t.failed + s.failed,
      fallback: t.fallback + s.fallback,
      inputTokens: t.inputTokens + s.inputTokens,
      outputTokens: t.outputTokens + s.outputTokens,
      costUsd: t.costUsd + s.costUsd,
    }),
    { provider: "all", requests: 0, ok: 0, failed: 0, fallback: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 },
  );
  const served = totals.ok + cacheHits;
  return {
    providers,
    totals,
    cacheHits,
    tokensSaved,
    cacheHitRate: served ? cacheHits / served : 0,
    errorsByKind: [...errors.entries()].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
  };
}

export const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
export const startOfMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
};

export async function recentEvents(take = 40) {
  return db.aiEvent.findMany({ orderBy: { createdAt: "desc" }, take });
}
