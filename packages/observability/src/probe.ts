/**
 * Uptime probe v0 (FR-OB-4, T-OBS-02). Each target is an HTTP(S) health URL that must answer 2xx within the timeout.
 * Targets come from configuration (CI variable TAMAM_PROBE_TARGETS), never from the repository. A down target raises a
 * `probe.down` alert to its named owner; the CI job runs every 5 minutes from a pipeline schedule.
 */
import type { AlertRouter } from "./alerts.js";

export interface ProbeTarget { name: string; url: string; tenantId?: string }
export interface ProbeResult { name: string; ok: boolean; status: number | null; ms: number; error?: string }

/** Parse `name=url,name=url` (whitespace tolerant). Names are [a-z0-9-]; URLs must be http(s). */
export function parseTargets(spec: string | undefined): ProbeTarget[] {
  if (!spec?.trim()) return [];
  return spec.split(",").map((s) => s.trim()).filter(Boolean).map((pair) => {
    const i = pair.indexOf("=");
    const name = pair.slice(0, i).trim();
    const url = pair.slice(i + 1).trim();
    if (i < 1 || !/^[a-z0-9-]+$/.test(name)) throw new Error(`bad probe target name in "${pair}"`);
    if (!/^https?:\/\//.test(url)) throw new Error(`probe target ${name} must be an http(s) URL`);
    return { name, url };
  });
}

export async function probeOnce(t: ProbeTarget, opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {}): Promise<ProbeResult> {
  const f = opts.fetchImpl ?? fetch;
  const t0 = performance.now();
  try {
    const res = await f(t.url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(opts.timeoutMs ?? 5000) });
    await res.body?.cancel();
    const ms = Math.round(performance.now() - t0);
    return { name: t.name, ok: res.status >= 200 && res.status < 300, status: res.status, ms };
  } catch (e) {
    return { name: t.name, ok: false, status: null, ms: Math.round(performance.now() - t0), error: (e as Error).name === "TimeoutError" ? "timeout" : (e as Error).message };
  }
}

export interface ProbeRun { results: ProbeResult[]; down: string[]; alerts: string[] }

/** Probe every target; raise one probe.down alert per failing target. */
export async function runProbe(targets: ProbeTarget[], router: AlertRouter, opts: { timeoutMs?: number; fetchImpl?: typeof fetch; tenantId?: string } = {}): Promise<ProbeRun> {
  const results = await Promise.all(targets.map((t) => probeOnce(t, opts)));
  const alerts: string[] = [];
  for (const r of results.filter((x) => !x.ok)) {
    const t = targets.find((x) => x.name === r.name)!;
    const d = await router.raise({ tenantId: t.tenantId ?? opts.tenantId ?? "_ops", kind: "probe.down", severity: "critical",
      detail: { target: r.name, status: r.status, ms: r.ms, error: r.error ?? null } });
    alerts.push(d.alertId);
  }
  return { results, down: results.filter((r) => !r.ok).map((r) => r.name), alerts };
}
