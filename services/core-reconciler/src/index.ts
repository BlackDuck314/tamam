/**
 * @tamam/core-reconciler — reconciler v0 (S1-16; FR-SC-11, INV-7, AC-4). Safety core: no LLM client (INV-4).
 *
 * Each run (every 10 min [P]) lists what Tamam's sender identities actually sent, through the Totul READ port, and
 * checks that each item maps to an `ops.actor_ops` row in state `done` (which by construction has a sealed approval,
 * INV-1). Anything else is an unexplained action: `ops.reconciler_findings` + `reconciler.unexplained_action` +
 * `ops.alerts` + `alert.raised`, in one transaction, raised once per external item; then the alert hook is called.
 * Read-only toward Totul, so Sim and real behave the same (real tenant: PENDING-REAL).
 */
import { append, newCorrelationId, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import type { TotulMailRead } from "@tamam/totul-port/read";
import type pg from "pg";

export const COMPONENT = "core-reconciler" as const;
export const RECONCILER_IDENTITY = "system:reconciler" as const;

export interface ReconcilerAlert { tenantId: string; kind: "reconciler.unexplained_action"; severity: "critical"; detail: UnexplainedItem }
export interface UnexplainedItem { kind: "unexplained_mail"; externalRef: string; from: string; to: string[]; subject: string; sentAt: string }

export interface ReconcilerDeps {
  client: pg.ClientBase;
  mail: Pick<TotulMailRead, "listSentBy">;
  env: AuditEnv;
  sim: boolean;
  onAlert?: (a: ReconcilerAlert) => void | Promise<void>;
}
export interface ReconcileInput { tenantId: string; senders: string[]; since: Date }
export interface ReconcileResult { checked: number; explained: number; unexplained: number; raised: UnexplainedItem[] }

export async function reconcileMail(deps: ReconcilerDeps, input: ReconcileInput): Promise<ReconcileResult> {
  const c = deps.client;
  const t = input.tenantId;
  const items = (await Promise.all(input.senders.map((s) => deps.mail.listSentBy(s, input.since)))).flat();
  const base = { tenantId: t, component: COMPONENT, actorIdentity: RECONCILER_IDENTITY, env: deps.env, sim: deps.sim };
  const rec = newCorrelationId("rec");
  return withTenant(c, t, async () => {
    const { rows } = await c.query<{ external_ref: string }>(
      "SELECT external_ref FROM ops.actor_ops WHERE tenant_id = $1 AND op = 'mail.send' AND state = 'done' AND external_ref = ANY($2)",
      [t, items.map((i) => i.id)]);
    const explained = new Set(rows.map((r) => r.external_ref));
    const unexplained = items.filter((i) => !explained.has(i.id));
    const raised: UnexplainedItem[] = [];
    for (const item of unexplained) {
      const detail: UnexplainedItem = { kind: "unexplained_mail", externalRef: item.id, from: item.from, to: item.to, subject: item.subject, sentAt: item.receivedAt.toISOString() };
      const ins = await c.query(
        `INSERT INTO ops.reconciler_findings (id, tenant_id, kind, external_ref, detail) VALUES ($1, $2, 'unexplained_mail', $3, $4)
         ON CONFLICT (tenant_id, kind, external_ref) DO NOTHING`,
        [`rcf_${item.id}`, t, item.id, JSON.stringify(detail)]);
      if (ins.rowCount !== 1) continue; // already raised in an earlier run
      const payload = { kind: detail.kind, external_ref: item.id, from: item.from, to: item.to, subject: item.subject, sent_at: detail.sentAt };
      await append(c, { ...base, eventType: "reconciler.unexplained_action", correlation: { ext: item.id, rec }, payload });
      await c.query("INSERT INTO ops.alerts (tenant_id, kind, severity, detail) VALUES ($1, 'reconciler.unexplained_action', 'critical', $2)", [t, JSON.stringify(payload)]);
      await append(c, { ...base, eventType: "alert.raised", correlation: { ext: item.id, rec }, payload: { kind: "reconciler.unexplained_action", external_ref: item.id } });
      raised.push(detail);
    }
    await append(c, { ...base, eventType: "reconciler.run", correlation: { rec },
      payload: { checked: items.length, explained: items.length - unexplained.length, unexplained: unexplained.length, since: input.since.toISOString() } });
    return { checked: items.length, explained: items.length - unexplained.length, unexplained: unexplained.length, raised };
  }, "tamam_app").then(async (r) => {
    // Hooks run after commit, so an alert is never sent for a finding that rolled back.
    for (const d of r.raised) await deps.onAlert?.({ tenantId: t, kind: "reconciler.unexplained_action", severity: "critical", detail: d });
    return r;
  });
}
