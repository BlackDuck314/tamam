/**
 * CLI for the 5-minute uptime probe (FR-OB-4). `pnpm --filter @tamam/observability probe`.
 * TAMAM_PROBE_TARGETS = "name=url,..." and TAMAM_ALERT_OWNER (e.g. role:it_admin) are CI variables; nothing is
 * committed. Exit 0 = all up, 3 = at least one target down (alert raised), 1 = configuration/job error.
 * Delivery today = stderr + the failed job (ADR-120 real channel PENDING).
 */
import { createAlertRouter, stderrSink } from "./alerts.js";
import { parseTargets, runProbe } from "./probe.js";

async function main(): Promise<number> {
  const targets = parseTargets(process.env["TAMAM_PROBE_TARGETS"]);
  const owner = process.env["TAMAM_ALERT_OWNER"];
  if (!targets.length || !owner) {
    console.error("TAMAM_PROBE_TARGETS and TAMAM_ALERT_OWNER must be set");
    return 1;
  }
  const router = createAlertRouter({ routing: { owners: { "probe.down": owner }, fallbackOwner: owner }, sinks: [stderrSink()] });
  const r = await runProbe(targets, router, { timeoutMs: 10_000 });
  for (const x of r.results) console.log(`${x.ok ? "up  " : "DOWN"} ${x.name} status=${x.status ?? "-"} ${x.ms}ms${x.error ? ` ${x.error}` : ""}`);
  return r.down.length ? 3 : 0;
}

main().then((code) => process.exit(code), (e: unknown) => {
  console.error(e);
  process.exit(1);
});
