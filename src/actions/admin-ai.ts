"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { getAiSettings, isAdminEmail, saveAiSettings, settingsSchema, type AiSettings } from "@/lib/ai/config";
import { checkCredentials } from "@/lib/ai/credentials";
import { PROVIDERS, recordEvent, resetCircuit } from "@/lib/ai/service";
import { PROVIDER_IDS, PROVIDER_LABELS, ProviderError, type ProviderId } from "@/lib/ai/types";
import { limit, retryMessage } from "@/lib/rate-limit";
import { log } from "@/lib/logger";
import type { ActionResult } from "@/lib/validation";

async function requireAdmin() {
  const user = await requireUser();
  // Non-admins get the same response as a missing page.
  if (!isAdminEmail(user.email)) notFound();
  return user;
}

export async function saveAiSettingsAction(input: AiSettings): Promise<ActionResult> {
  const user = await requireAdmin();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "Too many changes") };
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return { ok: false, error: `Invalid setting${i ? ` (${i.path.join(".")}: ${i.message})` : ""}` };
  }
  const s = parsed.data;
  if (!s.enabled[s.primary]) return { ok: false, error: "The primary provider must be enabled." };
  if (!Object.values(s.modesEnabled).some(Boolean)) return { ok: false, error: "Keep at least one mode enabled." };
  const before = await getAiSettings();
  await saveAiSettings(s, user.email);
  const changes: string[] = [];
  if (before.primary !== s.primary) changes.push(`primary ${before.primary} → ${s.primary}`);
  if (before.fallbackEnabled !== s.fallbackEnabled) changes.push(`fallback ${s.fallbackEnabled ? "on" : "off"}`);
  for (const p of PROVIDER_IDS) if (before.enabled[p] !== s.enabled[p]) changes.push(`${p} ${s.enabled[p] ? "enabled" : "disabled"}`);
  await recordEvent("system", "settings_changed", `Settings updated${changes.length ? `: ${changes.join(", ")}` : ""}.`, 0);
  log.info("ai.settings_changed", { changes: changes.length });
  revalidatePath("/admin/ai");
  return { ok: true };
}

const TestOutput = z.object({ ok: z.boolean(), word: z.string() });

/**
 * Connectivity test: lists models (free) and makes one tiny structured-output call with the
 * Economy model, unless `listOnly`. Reports status only; never echoes credentials.
 */
export async function testProviderAction(input: { provider: string; listOnly?: boolean }): Promise<
  ActionResult<{ provider: ProviderId; models: number; modelAvailable: boolean | null; call: string; latencyMs: number }>
> {
  const user = await requireAdmin();
  const rl = limit("write", user.id);
  if (!rl.ok) return { ok: false, error: retryMessage(rl, "Too many tests") };
  const id = (PROVIDER_IDS as readonly string[]).includes(input.provider) ? (input.provider as ProviderId) : null;
  if (!id) return { ok: false, error: "Unknown provider" };
  const p = PROVIDERS[id];
  if (!p.configured()) return { ok: false, error: `${PROVIDER_LABELS[id]} has no credential. Set ${p.envVar} in the server environment.` };
  const settings = await getAiSettings();
  const model = settings.models[id].economy;
  const started = Date.now();
  let models: string[] = [];
  try {
    models = await p.listModels();
  } catch (e) {
    const kind = e instanceof ProviderError ? e.kind : "unavailable";
    await recordEvent(id, "test_failed", `Connectivity test failed: ${kind}.`, 0);
    return { ok: false, error: `${PROVIDER_LABELS[id]}: ${describe(kind)}` };
  }
  const modelAvailable = models.length ? models.includes(model) : null;
  let call = "skipped";
  if (!input.listOnly) {
    try {
      const r = await p.generate(
        { system: "Reply with JSON only.", prompt: 'Return ok=true and word="ready".', schema: TestOutput, schemaName: "test", maxOutputTokens: 600, effort: "low", timeoutMs: 45_000 },
        model,
      );
      call = r.data.ok ? `ok (${model}, ${r.inputTokens + r.outputTokens} tokens)` : `unexpected output (${model})`;
    } catch (e) {
      const kind = e instanceof ProviderError ? e.kind : "unavailable";
      call = `failed: ${describe(kind)} (${model})`;
      await recordEvent(id, "test_failed", `Test call with ${model} failed: ${kind}.`, 0);
      return { ok: true, data: { provider: id, models: models.length, modelAvailable, call, latencyMs: Date.now() - started } };
    }
  }
  resetCircuit(id);
  await recordEvent(id, "test_passed", `Connectivity test passed (${models.length} models${input.listOnly ? "" : `; ${call}`}).`, 0);
  await checkCredentials(true);
  revalidatePath("/admin/ai");
  return { ok: true, data: { provider: id, models: models.length, modelAvailable, call, latencyMs: Date.now() - started } };
}

export async function listModelsAction(provider: string): Promise<ActionResult<string[]>> {
  await requireAdmin();
  const id = (PROVIDER_IDS as readonly string[]).includes(provider) ? (provider as ProviderId) : null;
  if (!id || !PROVIDERS[id].configured()) return { ok: false, error: "Provider not configured" };
  try {
    return { ok: true, data: await PROVIDERS[id].listModels() };
  } catch (e) {
    return { ok: false, error: describe(e instanceof ProviderError ? e.kind : "unavailable") };
  }
}

export async function resetProviderAction(provider: string): Promise<ActionResult> {
  await requireAdmin();
  const id = (PROVIDER_IDS as readonly string[]).includes(provider) ? (provider as ProviderId) : null;
  if (!id) return { ok: false, error: "Unknown provider" };
  resetCircuit(id);
  revalidatePath("/admin/ai");
  return { ok: true };
}

function describe(kind: string) {
  return (
    {
      auth: "the credential was rejected (invalid, expired or revoked)",
      quota: "quota or credits are exhausted",
      rate_limit: "rate limited; try again shortly",
      unavailable: "the service is unavailable or overloaded",
      timeout: "the request timed out",
      model_unavailable: "the model isn't available to this key",
      not_configured: "no credential configured",
      malformed: "unexpected response",
      refusal: "the request was refused",
      bad_request: "the request was rejected",
      too_long: "output limit reached",
    } as Record<string, string>
  )[kind] ?? kind;
}
