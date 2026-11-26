/**
 * Alert interface v0 (FR-OB-4, NFR-OBS-3). Every alert is routed to a NAMED owner from a routing table (data, not
 * code), recorded on `ops.alerts` (owner, channel, delivered_at) with an `alert.delivered` audit event, and handed to
 * the configured sinks. The real delivery channel is ADR-120 (PENDING): until it is decided, the only sinks are the
 * local in-memory test sink and the stderr sink used by CI jobs (a failing job notifies the pipeline owner).
 */
import { append, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import type pg from "pg";

export type Severity = "warning" | "critical";

/** NFR-OBS-3 alert kinds plus the S1 job kinds. Other kinds are allowed and go to the fallback owner. */
export const KNOWN_ALERT_KINDS = [
  "verify.failed", "reconciler.unexplained_action", "brakes.engaged", "flow.paused", "audit.chain_tamper", "probe.down",
] as const;

export interface Alert {
  tenantId: string;
  kind: string;
  severity: Severity;
  detail: Record<string, unknown>;
}

export interface Delivery { alertId: string; alert: Alert; owner: string; channel: string; at: Date }

export interface AlertSink {
  readonly channel: string;
  deliver(d: Delivery): Promise<void>;
}

/** Owner names are role/person handles (e.g. `role:it_admin`), never contact details; contacts live with the channel. */
export interface AlertRouting { owners: Partial<Record<string, string>>; fallbackOwner: string }

export interface AlertRouterOptions {
  routing: AlertRouting;
  sinks: AlertSink[];
  /** When set, deliveries are recorded on ops.alerts + the audit chain (as tamam_app). */
  client?: pg.ClientBase;
  env?: AuditEnv;
  sim?: boolean;
  now?: () => Date;
}

export interface AlertRouter {
  ownerFor(kind: string): string;
  raise(alert: Alert): Promise<Delivery>;
}

const OWNER = /^(role|per|usr|team):[a-z0-9_]+$/;

export function createAlertRouter(o: AlertRouterOptions): AlertRouter {
  if (!OWNER.test(o.routing.fallbackOwner)) throw new Error(`fallbackOwner must be a named owner handle, got "${o.routing.fallbackOwner}"`);
  for (const [k, v] of Object.entries(o.routing.owners)) {
    if (!v || !OWNER.test(v)) throw new Error(`owner for ${k} must be a named owner handle, got "${String(v)}"`);
  }
  if (o.sinks.length === 0) throw new Error("an alert router needs at least one sink");
  const now = () => (o.now ? o.now() : new Date());
  const ownerFor = (kind: string) => o.routing.owners[kind] ?? o.routing.fallbackOwner;

  async function record(a: Alert, owner: string, channel: string, at: Date): Promise<string> {
    const c = o.client!;
    return withTenant(c, a.tenantId, async () => {
      // A service may already have written the row (verifier, reconciler, chain-verify): claim the oldest undelivered one.
      const claimed = await c.query<{ id: string }>(
        `UPDATE ops.alerts SET owner = $3, channel = $4, delivered_at = $5
          WHERE id = (SELECT id FROM ops.alerts WHERE tenant_id = $1 AND kind = $2 AND delivered_at IS NULL ORDER BY id LIMIT 1 FOR UPDATE)
          RETURNING id`, [a.tenantId, a.kind, owner, channel, at]);
      const id = claimed.rows[0]?.id ?? (await c.query<{ id: string }>(
        `INSERT INTO ops.alerts (tenant_id, kind, severity, detail, raised_at, owner, channel, delivered_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$5) RETURNING id`, [a.tenantId, a.kind, a.severity, JSON.stringify(a.detail), at, owner, channel])).rows[0]!.id;
      await append(c, {
        tenantId: a.tenantId, component: "observability", eventType: "alert.delivered", actorIdentity: "system:alert-router", env: o.env ?? "test",
        sim: o.sim ?? false, ts: at, correlation: { alr: `alr_${id}` }, payload: { alert_id: Number(id), kind: a.kind, severity: a.severity, owner, channel },
      });
      return `alr_${id}`;
    }, "tamam_app");
  }

  return {
    ownerFor,
    async raise(alert) {
      const owner = ownerFor(alert.kind);
      const at = now();
      const channel = o.sinks.map((s) => s.channel).join(",");
      const alertId = o.client ? await record(alert, owner, channel, at) : `alr_local_${at.getTime()}`;
      const d: Delivery = { alertId, alert, owner, channel, at };
      // Every sink gets it; one failing sink does not stop the others, but the raise still fails loudly.
      const results = await Promise.allSettled(o.sinks.map((s) => s.deliver(d)));
      const failed = results.filter((r) => r.status === "rejected");
      if (failed.length) throw new Error(`alert ${alertId} (${alert.kind}) failed on ${failed.length} sink(s)`);
      return d;
    },
  };
}

/** Local test sink: keeps deliveries in memory, per owner. */
export function memorySink(channel = "memory"): AlertSink & { deliveries: Delivery[]; inbox(owner: string): Delivery[] } {
  const deliveries: Delivery[] = [];
  return {
    channel, deliveries,
    inbox: (owner) => deliveries.filter((d) => d.owner === owner),
    deliver(d) {
      deliveries.push(d);
      return Promise.resolve();
    },
  };
}

/** CI/job sink: one line on stderr. The job's own failure is what notifies today; ADR-120 decides the real channel. */
export function stderrSink(write: (line: string) => void = (l) => process.stderr.write(`${l}\n`)): AlertSink {
  return {
    channel: "stderr",
    deliver(d) {
      write(`ALERT ${d.alert.severity.toUpperCase()} ${d.alert.kind} owner=${d.owner} tenant=${d.alert.tenantId} id=${d.alertId} ${JSON.stringify(d.alert.detail)}`);
      return Promise.resolve();
    },
  };
}
