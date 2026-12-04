"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { PlugZap, RotateCcw, Save } from "lucide-react";
import { listModelsAction, resetProviderAction, saveAiSettingsAction, testProviderAction } from "@/actions/admin-ai";
import type { AiSettings } from "@/lib/ai/config";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormError, inputClass } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type P = "openai" | "gemini" | "anthropic";
type M = "economy" | "balanced" | "comprehensive";
const PROVIDERS: { id: P; label: string }[] = [
  { id: "openai", label: "OpenAI" },
  { id: "gemini", label: "Google Gemini" },
  { id: "anthropic", label: "Anthropic Claude" },
];
const MODES: M[] = ["economy", "balanced", "comprehensive"];

const LIMIT_FIELDS: { key: keyof AiSettings["limits"]; label: string; hint?: string; step?: number }[] = [
  { key: "userRequestsPerHour", label: "Requests per user per hour" },
  { key: "userRequestsPerDay", label: "Requests per user per day" },
  { key: "userTokensPerDay", label: "Tokens per user per day" },
  { key: "userTokensPerMonth", label: "Tokens per user per month" },
  { key: "appTokensPerDay", label: "App tokens per day", hint: "All users combined" },
  { key: "appTokensPerMonth", label: "App tokens per month", hint: "All users combined" },
  { key: "appUsdPerMonth", label: "App spend cap per month (USD)", hint: "Estimated; 0 = no cap", step: 0.01 },
  { key: "userConcurrent", label: "Concurrent requests per user" },
  { key: "appConcurrent", label: "Concurrent requests (whole app)" },
  { key: "maxInputTokensPerRequest", label: "Max input tokens per request" },
  { key: "comprehensiveConfirmTokens", label: "Confirm Comprehensive jobs above (tokens)" },
];

export function ProviderTestButton({ provider, failing }: { provider: P; failing: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function test() {
    setBusy(true);
    setResult(null);
    const res = await testProviderAction({ provider }).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    setBusy(false);
    if (!res.ok) return setResult({ ok: false, text: res.error });
    const d = res.data;
    const ok = d.call.startsWith("ok");
    setResult({
      ok,
      text: `${d.models} models available${d.modelAvailable === false ? " (Economy model NOT in list)" : ""}. Test call: ${d.call}. ${(d.latencyMs / 1000).toFixed(1)} s.`,
    });
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={test} loading={busy}>
          {!busy && <PlugZap className="h-4 w-4" aria-hidden />} Test
        </Button>
        {failing && (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await resetProviderAction(provider);
              router.refresh();
            }}
          >
            <RotateCcw className="h-4 w-4" aria-hidden /> Retry now
          </Button>
        )}
      </div>
      <p role="status" className={cn("text-xs", result ? (result.ok ? "text-emerald-700" : "text-red-600") : "sr-only")}>
        {result?.text ?? ""}
      </p>
      <p className="text-xs text-muted">Test lists models (free) and makes one tiny request with the Economy model.</p>
    </div>
  );
}

export function AiSettingsForm({ initial }: { initial: AiSettings }) {
  const router = useRouter();
  const toast = useToast();
  const uid = useId();
  const [s, setS] = useState<AiSettings>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [models, setModels] = useState<Partial<Record<P, string[]>>>({});
  const [loadingModels, setLoadingModels] = useState<P | null>(null);

  const set = (patch: Partial<AiSettings>) => setS((v) => ({ ...v, ...patch }));
  const usedModels = [...new Set(PROVIDERS.flatMap((p) => MODES.map((m) => s.models[p.id][m])))];

  async function loadModels(p: P) {
    setLoadingModels(p);
    const res = await listModelsAction(p).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    setLoadingModels(null);
    if (!res.ok) return toast.error(res.error);
    setModels((m) => ({ ...m, [p]: res.data }));
    toast.success(`${res.data.length} models loaded`);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const res = await saveAiSettingsAction(s).catch(() => ({ ok: false as const, error: "Couldn't reach the server." }));
    setSaving(false);
    if (!res.ok) return setError(res.error);
    toast.success("Settings saved");
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <Card className="grid gap-5 p-5 md:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Primary provider</span>
          <select className={cn(inputClass, "h-10")} value={s.primary} onChange={(e) => set({ primary: e.target.value as P })}>
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Fallback provider</span>
          <select className={cn(inputClass, "h-10")} value={s.fallback} onChange={(e) => set({ fallback: e.target.value as P })}>
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="text-sm">
          <legend className="mb-1 font-medium">Providers</legend>
          <label className="flex items-center gap-2 py-1">
            <input type="checkbox" className="accent-[var(--color-accent)]" checked={s.fallbackEnabled} onChange={(e) => set({ fallbackEnabled: e.target.checked })} />
            Automatic fallback enabled
          </label>
          {PROVIDERS.map((p) => (
            <label key={p.id} className="flex items-center gap-2 py-1">
              <input
                type="checkbox"
                className="accent-[var(--color-accent)]"
                checked={s.enabled[p.id]}
                onChange={(e) => set({ enabled: { ...s.enabled, [p.id]: e.target.checked } })}
              />
              {p.label} enabled
            </label>
          ))}
        </fieldset>
        <fieldset className="text-sm">
          <legend className="mb-1 font-medium">Modes available to users</legend>
          {MODES.map((m) => (
            <label key={m} className="flex items-center gap-2 py-1 capitalize">
              <input
                type="checkbox"
                className="accent-[var(--color-accent)]"
                checked={s.modesEnabled[m]}
                onChange={(e) => set({ modesEnabled: { ...s.modesEnabled, [m]: e.target.checked } })}
              />
              {m}
            </label>
          ))}
        </fieldset>
      </Card>

      <Card className="space-y-4 p-5">
        <h3 className="font-semibold">Models per mode</h3>
        <div className="space-y-4">
          {PROVIDERS.map((p) => (
            <fieldset key={p.id} className="grid items-end gap-3 sm:grid-cols-[10rem_1fr_1fr_1fr_auto]">
              <legend className="sr-only">{p.label} models</legend>
              <span className="text-sm font-medium sm:pb-2.5">{p.label}</span>
              {MODES.map((m) => (
                <label key={m} className="block text-xs">
                  <span className="mb-1 block capitalize text-muted">{m}</span>
                  <input
                    className={cn(inputClass, "h-9 font-mono text-xs")}
                    value={s.models[p.id][m]}
                    list={models[p.id] ? `${uid}-${p.id}` : undefined}
                    maxLength={80}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(e) => set({ models: { ...s.models, [p.id]: { ...s.models[p.id], [m]: e.target.value.trim() } } })}
                  />
                </label>
              ))}
              <Button type="button" variant="ghost" size="sm" loading={loadingModels === p.id} onClick={() => loadModels(p.id)}>
                Load list
              </Button>
              {models[p.id] && (
                <datalist id={`${uid}-${p.id}`}>
                  {models[p.id]!.map((id) => (
                    <option key={id} value={id} />
                  ))}
                </datalist>
              )}
            </fieldset>
          ))}
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <h3 className="font-semibold">Prices (USD per million tokens)</h3>
        <p className="text-xs text-muted">Used only to estimate costs. Check your provider&apos;s current price list. Leave blank if unknown: the cost then shows as $0.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {usedModels.map((model) => {
            const p = s.prices[model];
            const setPrice = (i: 0 | 1, v: string) => {
              const n = v === "" ? null : Math.max(0, Number(v));
              const next = { ...s.prices };
              const cur: [number, number] = p ? [...p] : [0, 0];
              if (n == null && !p) return;
              cur[i] = n ?? 0;
              next[model] = cur;
              set({ prices: next });
            };
            return (
              <div key={model} className="rounded-lg border border-line p-2.5 text-xs">
                <p className="mb-1.5 truncate font-mono">{model}</p>
                <div className="grid grid-cols-2 gap-2">
                  <label>
                    <span className="text-muted">Input</span>
                    <input type="number" min={0} step="0.001" inputMode="decimal" className={cn(inputClass, "h-8 text-xs")} value={p ? p[0] : ""} onChange={(e) => setPrice(0, e.target.value)} />
                  </label>
                  <label>
                    <span className="text-muted">Output</span>
                    <input type="number" min={0} step="0.001" inputMode="decimal" className={cn(inputClass, "h-8 text-xs")} value={p ? p[1] : ""} onChange={(e) => setPrice(1, e.target.value)} />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <Card className="space-y-3 p-5">
        <h3 className="font-semibold">Limits</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LIMIT_FIELDS.map((f) => (
            <label key={f.key} className="block text-sm">
              <span className="mb-1 block font-medium">{f.label}</span>
              <input
                type="number"
                min={0}
                step={f.step ?? 1}
                inputMode="numeric"
                required
                className={cn(inputClass, "h-9")}
                value={s.limits[f.key]}
                onChange={(e) => set({ limits: { ...s.limits, [f.key]: e.target.value === "" ? 0 : Number(e.target.value) } })}
              />
              {f.hint && <span className="mt-0.5 block text-xs text-muted">{f.hint}</span>}
            </label>
          ))}
        </div>
      </Card>

      <FormError message={error} />
      <Button type="submit" loading={saving}>
        {!saving && <Save className="h-4 w-4" aria-hidden />} Save settings
      </Button>
    </form>
  );
}
