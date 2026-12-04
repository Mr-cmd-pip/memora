import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, CircleHelp, KeyRound, XCircle } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getAiSettings, isAdminEmail } from "@/lib/ai/config";
import { checkCredentials, credentialStatus, type CredentialStatus } from "@/lib/ai/credentials";
import { periodStats, recentEvents, startOfMonth, startOfToday, type PeriodStats } from "@/lib/ai/stats";
import { PROVIDER_LABELS, type ProviderId } from "@/lib/ai/types";
import { Badge, Card } from "@/components/ui/card";
import { AiSettingsForm, ProviderTestButton } from "@/components/admin/ai-admin";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "AI administration" };

const nf = new Intl.NumberFormat("en-US");
const usd = (n: number) => (n < 0.01 && n > 0 ? "< $0.01" : `$${n.toFixed(2)}`);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const label = (p: string) => PROVIDER_LABELS[p as ProviderId] ?? p;

export default async function AiAdminPage() {
  const user = await requireUser("/admin/ai");
  if (!isAdminEmail(user.email)) notFound();
  await checkCredentials();
  const [settings, today, month, events] = await Promise.all([getAiSettings(), periodStats(startOfToday()), periodStats(startOfMonth()), recentEvents()]);
  const creds = credentialStatus();
  const lim = settings.limits;
  const activeModels = [...new Set(creds.filter((c) => c.configured && settings.enabled[c.provider]).flatMap((c) => Object.values(settings.models[c.provider])))];
  const unpriced = activeModels.filter((m) => !settings.prices[m]);

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-8 px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">AI administration</h1>
        <p className="mt-1 text-sm text-muted">
          Providers, credentials, usage and limits. API keys are read from the server environment and are never shown
          here beyond their last four characters. Costs are estimates from the configured prices.
        </p>
      </header>

      <section aria-labelledby="providers-h" className="space-y-3">
        <h2 id="providers-h" className="text-lg font-semibold">Providers</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {creds.map((c) => (
            <ProviderCard
              key={c.provider}
              c={c}
              role={settings.primary === c.provider ? "Primary" : settings.fallbackEnabled && settings.fallback === c.provider ? "Fallback" : null}
              enabled={settings.enabled[c.provider]}
              models={settings.models[c.provider]}
            />
          ))}
        </div>
        <p className="text-sm text-muted">
          Order: cache → {label(settings.primary)}
          {settings.fallbackEnabled && settings.fallback !== settings.primary ? ` → ${label(settings.fallback)} (on outages, rate limits, quota or credential failures)` : " (fallback off)"}
          .
        </p>
      </section>

      <section aria-labelledby="usage-h" className="space-y-3">
        <h2 id="usage-h" className="text-lg font-semibold">Usage</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Requests today" value={nf.format(today.totals.requests)} sub={`${nf.format(month.totals.requests)} this month`} />
          <Stat
            label="Tokens today"
            value={nf.format(today.totals.inputTokens + today.totals.outputTokens)}
            sub={`${nf.format(month.totals.inputTokens + month.totals.outputTokens)} this month · app limit ${nf.format(lim.appTokensPerMonth)}`}
          />
          <Stat
            label="Estimated cost"
            value={usd(today.totals.costUsd)}
            sub={`${usd(month.totals.costUsd)} this month${lim.appUsdPerMonth ? ` of ${usd(lim.appUsdPerMonth)}` : ""}${unpriced.length ? ` · no price set for ${unpriced.join(", ")} (counted as $0)` : ""}`}
          />
          <Stat
            label="Cache hit rate (month)"
            value={pct(month.cacheHitRate)}
            sub={`${nf.format(month.cacheHits)} hits · ~${nf.format(month.tokensSaved)} tokens saved`}
          />
        </div>
        <UsageTable id="usage-month" caption="By provider, this month" stats={month} />
        <UsageTable id="usage-today" caption="By provider, today" stats={today} />
      </section>

      <section aria-labelledby="events-h" className="space-y-3">
        <h2 id="events-h" className="text-lg font-semibold">Recent events</h2>
        <p className="text-sm text-muted">Credential failures, quota exhaustion, outages, fallbacks, key rotations, renewal reminders and setting changes.</p>
        {events.length === 0 ? (
          <Card className="p-5 text-sm text-muted">No events yet.</Card>
        ) : (
          <div tabIndex={0} role="region" aria-labelledby="events-h" className="max-h-96 overflow-auto rounded-xl border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-stone-50 text-xs text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">When</th>
                  <th scope="col" className="px-4 py-2 font-medium">Provider</th>
                  <th scope="col" className="px-4 py-2 font-medium">Event</th>
                  <th scope="col" className="px-4 py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {events.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap px-4 py-2 text-muted">
                      <time dateTime={e.createdAt.toISOString()}>{e.createdAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</time>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2">{label(e.provider)}</td>
                    <td className="whitespace-nowrap px-4 py-2">
                      <Badge tone={/failed|exhausted|outage|due|unavailable|budget/.test(e.kind) ? "warning" : /passed|rotated|added/.test(e.kind) ? "success" : "neutral"}>
                        {e.kind.replace(/_/g, " ")}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 text-stone-700">{e.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="settings-h" className="space-y-3">
        <h2 id="settings-h" className="text-lg font-semibold">Settings</h2>
        <AiSettingsForm initial={settings} />
      </section>

      <section aria-labelledby="renew-h" className="space-y-2 text-sm text-stone-700">
        <h2 id="renew-h" className="text-lg font-semibold text-ink">Rotating a key</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Create a new key in the provider&apos;s console (keys are never created automatically).</li>
          <li>
            Set it as <code>GOOGLE_GENERATIVE_AI_API_KEY</code> in the deployment&apos;s secret manager (optional providers:{" "}
            <code>OPENAI_API_KEY</code>, <code>ANTHROPIC_API_KEY</code>).
          </li>
          <li>Restart the app. The change is detected automatically and verified; use “Test” above to check right away.</li>
          <li>Revoke the old key in the provider&apos;s console.</li>
        </ol>
      </section>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </Card>
  );
}

function ProviderCard({
  c,
  role,
  enabled,
  models,
}: {
  c: CredentialStatus;
  role: string | null;
  enabled: boolean;
  models: Record<string, string>;
}) {
  const r = c.renewal;
  const Icon = !c.configured ? CircleHelp : c.health === "failing" ? XCircle : CheckCircle2;
  return (
    <Card className={cn("space-y-3 p-4", !enabled && "opacity-70")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{c.label}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {role && <Badge tone="accent">{role}</Badge>}
            {!enabled && <Badge>Disabled</Badge>}
          </div>
        </div>
        <span className={cn("flex items-center gap-1 text-sm", !c.configured ? "text-muted" : c.health === "failing" ? "text-red-600" : "text-emerald-700")}>
          <Icon className="h-4 w-4" aria-hidden />
          {!c.configured ? "Not configured" : c.health === "failing" ? `Failing (${c.failure?.replace(/_/g, " ")})` : "Available"}
        </span>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">Key</dt>
        <dd className="flex items-center gap-1 font-mono text-xs">
          <KeyRound className="h-3.5 w-3.5 text-muted" aria-hidden />
          {c.configured ? (c.hint === "profile" ? "sign-in profile" : `…${c.hint}`) : <span className="font-sans text-muted">{c.envVar} not set</span>}
        </dd>
        <dt className="text-muted">Models</dt>
        <dd className="text-xs">
          {models.economy} · <strong className="font-medium">{models.balanced}</strong> · {models.comprehensive}
        </dd>
        {r && (
          <>
            <dt className="text-muted">Renewal</dt>
            <dd className={cn("text-xs", r.state === "warning" && "text-amber-700", (r.state === "urgent" || r.state === "expired") && "font-medium text-red-600")}>
              {r.state === "unknown" ? (
                <span className="flex items-start gap-1 text-amber-700">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Set OPENAI_KEY_CREATED_AT to track the {r.renewalDays}-day renewal.
                </span>
              ) : r.state === "expired" ? (
                `Overdue since ${r.renewsOn}`
              ) : (
                `${r.renewsOn} · ${r.daysRemaining} day${r.daysRemaining === 1 ? "" : "s"} left`
              )}
            </dd>
          </>
        )}
        {c.failingUntil && (
          <>
            <dt className="text-muted">Retry after</dt>
            <dd className="text-xs">{new Date(c.failingUntil).toLocaleTimeString("en-US", { timeStyle: "short" })}</dd>
          </>
        )}
      </dl>
      {c.configured && <ProviderTestButton provider={c.provider} failing={c.health === "failing"} />}
    </Card>
  );
}

function UsageTable({ id, caption, stats }: { id: string; caption: string; stats: PeriodStats }) {
  return (
    <div tabIndex={0} role="region" aria-labelledby={`${id}-cap`} className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <caption id={`${id}-cap`} className="px-4 pt-3 text-left text-sm font-medium">
          {caption}
        </caption>
        <thead className="text-xs text-muted">
          <tr>
            {["Provider", "Requests", "Succeeded", "Failed", "Fallback", "Input tokens", "Output tokens", "Est. cost"].map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap px-4 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line tabular-nums">
          {stats.providers.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-3 text-muted">
                No provider requests.
              </td>
            </tr>
          )}
          {stats.providers.map((s) => (
            <tr key={s.provider}>
              <th scope="row" className="whitespace-nowrap px-4 py-2 font-medium">{label(s.provider)}</th>
              <td className="px-4 py-2">{nf.format(s.requests)}</td>
              <td className="px-4 py-2">{nf.format(s.ok)}</td>
              <td className={cn("px-4 py-2", s.failed > 0 && "text-red-600")}>{nf.format(s.failed)}</td>
              <td className="px-4 py-2">{nf.format(s.fallback)}</td>
              <td className="px-4 py-2">{nf.format(s.inputTokens)}</td>
              <td className="px-4 py-2">{nf.format(s.outputTokens)}</td>
              <td className="px-4 py-2">{usd(s.costUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {stats.errorsByKind.length > 0 && (
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          Failures: {stats.errorsByKind.map((e) => `${e.kind.replace(/_/g, " ")} ×${e.count}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
