import "server-only";
import { createHash } from "node:crypto";
import { db } from "../db";
import { log } from "../logger";
import { PROVIDERS, recordEvent, resetCircuit, providerCircuit } from "./service";
import { PROVIDER_IDS, PROVIDER_LABELS, type ProviderId } from "./types";

/*
 * Credential lifecycle. Keys live only in environment variables; this module never stores or
 * returns them. It tracks a one-way fingerprint to notice rotations, computes the OpenAI
 * renewal date from OPENAI_KEY_CREATED_AT + OPENAI_KEY_RENEWAL_DAYS, raises admin notices
 * 7, 3 and 1 days before renewal, and verifies connectivity after a key changes.
 * Keys are never generated or renewed automatically.
 */

const WARN_DAYS = [7, 3, 1] as const;
const DAY = 86400_000;

const fingerprint = (key: string) => createHash("sha256").update(`cardio-key:${key}`).digest("hex").slice(0, 16);

const ENV_KEY: Record<ProviderId, string> = {
  openai: "OPENAI_API_KEY",
  gemini: "GOOGLE_GENERATIVE_AI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
};

export type Renewal = {
  createdAt: string | null;
  renewalDays: number;
  renewsOn: string | null;
  daysRemaining: number | null;
  /** ok | warning (≤7 days) | urgent (≤1 day) | expired | unknown (no creation date set) */
  state: "ok" | "warning" | "urgent" | "expired" | "unknown";
};

export function openAiRenewal(now = Date.now()): Renewal {
  const days = Math.max(1, Number(process.env.OPENAI_KEY_RENEWAL_DAYS) || 30);
  const raw = process.env.OPENAI_KEY_CREATED_AT ?? "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  const created = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
  if (!m || Number.isNaN(created)) return { createdAt: null, renewalDays: days, renewsOn: null, daysRemaining: null, state: "unknown" };
  const renews = created + days * DAY;
  const remaining = Math.ceil((renews - now) / DAY);
  return {
    createdAt: new Date(created).toISOString().slice(0, 10),
    renewalDays: days,
    renewsOn: new Date(renews).toISOString().slice(0, 10),
    daysRemaining: remaining,
    state: remaining <= 0 ? "expired" : remaining <= 1 ? "urgent" : remaining <= 7 ? "warning" : "ok",
  };
}

export type CredentialStatus = {
  provider: ProviderId;
  label: string;
  envVar: string;
  configured: boolean;
  /** Last 4 characters only. */
  hint: string | null;
  /** Current health from recent calls. */
  health: "ok" | "failing" | "unknown";
  failure: string | null;
  failingUntil: string | null;
  renewal: Renewal | null;
};

export function credentialStatus(): CredentialStatus[] {
  return PROVIDER_IDS.map((id) => {
    const p = PROVIDERS[id];
    const c = providerCircuit(id);
    return {
      provider: id,
      label: PROVIDER_LABELS[id],
      envVar: p.envVar,
      configured: p.configured(),
      hint: p.keyHint(),
      health: !p.configured() ? "unknown" : c ? "failing" : "ok",
      failure: c ? c.kind : null,
      failingUntil: c ? new Date(c.until).toISOString() : null,
      renewal: id === "openai" && p.configured() ? openAiRenewal() : null,
    };
  });
}

/* ---------- periodic checks (rotation, renewal warnings) ---------- */

const STATE_KEY = "ai.credentialState";
type State = { fingerprints: Partial<Record<ProviderId, string>>; warned: Record<string, boolean> };
const g = globalThis as unknown as { __aiCredCheckAt?: number; __aiCredCheckRunning?: boolean };

async function loadState(): Promise<State> {
  const row = await db.aiSetting.findUnique({ where: { key: STATE_KEY } });
  try {
    return row ? (JSON.parse(row.value) as State) : { fingerprints: {}, warned: {} };
  } catch {
    return { fingerprints: {}, warned: {} };
  }
}

/** Runs at most every 10 minutes (triggered from the health check and the admin dashboard). */
export async function checkCredentials(force = false) {
  if (g.__aiCredCheckRunning) return;
  if (!force && g.__aiCredCheckAt && Date.now() - g.__aiCredCheckAt < 10 * 60_000) return;
  g.__aiCredCheckRunning = true;
  g.__aiCredCheckAt = Date.now();
  try {
    const state = await loadState();
    const rotated: ProviderId[] = [];
    for (const id of PROVIDER_IDS) {
      const key = process.env[ENV_KEY[id]];
      const fp = key ? fingerprint(key) : "";
      const prev = state.fingerprints[id] ?? "";
      if (fp !== prev) {
        if (prev && fp) rotated.push(id);
        else if (prev && !fp) await recordEvent(id, "key_removed", `${ENV_KEY[id]} is no longer set.`, 0);
        else if (!prev && fp) await recordEvent(id, "key_added", `${ENV_KEY[id]} configured (…${key!.slice(-4)}).`, 0);
        state.fingerprints[id] = fp;
      }
    }

    for (const id of rotated) {
      // New key: clear any "failing" state from the old key, then verify the new one works.
      resetCircuit(id);
      const ok = await verifyConnectivity(id);
      await recordEvent(id, "key_rotated", `${ENV_KEY[id]} changed (now …${process.env[ENV_KEY[id]]!.slice(-4)}). Connectivity check ${ok.ok ? "passed" : `FAILED: ${ok.error}`}.`, 0);
      // Renewal warnings restart for the new key.
      for (const k of Object.keys(state.warned)) if (k.startsWith(`${id}:`)) delete state.warned[k];
    }

    // OpenAI renewal reminders at 7, 3 and 1 days, once each per key.
    const r = openAiRenewal();
    const fp = state.fingerprints.openai ?? "";
    if (fp && r.daysRemaining != null) {
      if (r.daysRemaining <= 0 && !state.warned[`openai:${fp}:expired`]) {
        state.warned[`openai:${fp}:expired`] = true;
        await recordEvent("openai", "renewal_due", `The OpenAI key reached its ${r.renewalDays}-day renewal date (${r.renewsOn}). Create a new key, update OPENAI_API_KEY and OPENAI_KEY_CREATED_AT, and restart.`, 0);
        log.warn("ai.key_renewal_due", { provider: "openai", renewsOn: r.renewsOn });
      } else {
        for (const d of WARN_DAYS) {
          if (r.daysRemaining <= d && r.daysRemaining > 0 && !state.warned[`openai:${fp}:${d}`]) {
            for (const dd of WARN_DAYS) if (dd >= d) state.warned[`openai:${fp}:${dd}`] = true;
            await recordEvent("openai", "renewal_warning", `The OpenAI key should be renewed in ${r.daysRemaining} day${r.daysRemaining === 1 ? "" : "s"} (on ${r.renewsOn}).`, 0);
            log.warn("ai.key_renewal_warning", { provider: "openai", daysRemaining: r.daysRemaining });
            break;
          }
        }
      }
    }

    await db.aiSetting.upsert({ where: { key: STATE_KEY }, create: { key: STATE_KEY, value: JSON.stringify(state) }, update: { value: JSON.stringify(state) } });
  } catch (e) {
    log.error("ai.credential_check_failed", undefined, e);
  } finally {
    g.__aiCredCheckRunning = false;
  }
}

/** Cheap connectivity check (lists models; costs no tokens). */
export async function verifyConnectivity(id: ProviderId): Promise<{ ok: boolean; error?: string; models?: string[] }> {
  try {
    const models = await PROVIDERS[id].listModels();
    return { ok: true, models };
  } catch (e) {
    const kind = (e as { kind?: string }).kind ?? "unavailable";
    return { ok: false, error: kind };
  }
}
