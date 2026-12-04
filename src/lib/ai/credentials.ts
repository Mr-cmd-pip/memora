import "server-only";
import { createHash } from "node:crypto";
import { db } from "../db";
import { log } from "../logger";
import { PROVIDERS, recordEvent, resetCircuit, providerCircuit } from "./service";
import { PROVIDER_IDS, PROVIDER_LABELS, type ProviderId } from "./types";

/*
 * Credential lifecycle. Keys live only in environment variables; this module never stores or
 * returns them. It tracks a one-way fingerprint to notice rotations and verifies connectivity
 * after a key changes.
 * Keys are never generated or renewed automatically.
 */

const fingerprint = (key: string) => createHash("sha256").update(`cardio-key:${key}`).digest("hex").slice(0, 16);

const ENV_KEY: Record<ProviderId, string> = {
  gemini: "GOOGLE_GENERATIVE_AI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
};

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
    };
  });
}

/* ---------- periodic checks (key rotation) ---------- */

const STATE_KEY = "ai.credentialState";
type State = { fingerprints: Partial<Record<ProviderId, string>> };
const g = globalThis as unknown as { __aiCredCheckAt?: number; __aiCredCheckRunning?: boolean };

async function loadState(): Promise<State> {
  const row = await db.aiSetting.findUnique({ where: { key: STATE_KEY } });
  try {
    return row ? (JSON.parse(row.value) as State) : { fingerprints: {} };
  } catch {
    return { fingerprints: {} };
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
