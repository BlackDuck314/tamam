/**
 * @tamam/core-brakes — kill switch (S1-04; FR-SC-10, INV-6, AC-5). Safety core: no LLM client (INV-4).
 *
 * engage(): one transaction sets `ops.brakes.engaged`, moves every queued Actor op to `held`, audits
 * `brakes.engaged` (+ one `actor.op.held` per op) and `NOTIFY tamam_brakes`. The Actor re-checks the row before every op
 * under a shared per-tenant advisory lock that engage() takes exclusively, so an op already dequeued stops at its
 * pre-execute check and engage() never races an op into `executing`. An op already inside the Totul call when the
 * brakes engage completes (at most one per worker); nothing new starts.
 * release(): (no-op when not engaged) clears the flag, re-queues held ops in their original order, audits, and notifies.
 * The SSE banner is a stub: `BrakesFeed` turns notifications into `text/event-stream` frames for the api to fan out.
 */
import { EventEmitter } from "node:events";
import { append, newCorrelationId, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import pg from "pg";

export const COMPONENT = "core-brakes" as const;
export const CHANNEL = "tamam_brakes";

export interface BrakesState { tenantId: string; engaged: boolean; by: string | null; at: string | null; reason: string | null }
export interface BrakesCtx { env: AuditEnv; sim?: boolean }

async function current(c: Pick<pg.ClientBase, "query">, tenantId: string): Promise<BrakesState> {
  const { rows } = await c.query<{ engaged: boolean; engaged_by: string | null; engaged_at: Date | null; reason: string | null }>(
    "SELECT engaged, engaged_by, engaged_at, reason FROM ops.brakes WHERE tenant_id = $1", [tenantId]);
  const r = rows[0];
  return { tenantId, engaged: r?.engaged ?? false, by: r?.engaged_by ?? null, at: r?.engaged_at?.toISOString() ?? null, reason: r?.reason ?? null };
}

export async function state(client: pg.ClientBase, tenantId: string): Promise<BrakesState> {
  return current(client, tenantId);
}

/** IT-admin fixed control (POST /v1/brakes). Returns the ops that were held, in queue order. */
export async function engage(client: pg.ClientBase, tenantId: string, by: string, reason: string, ctx: BrakesCtx): Promise<{ held: string[]; state: BrakesState }> {
  return withTenant(client, tenantId, async () => {
    // Exclusive per-tenant lock: waits for any Actor transaction that is between its brakes check and `executing`.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('ops.brakes:' || $1, 0))", [tenantId]);
    await client.query(
      `INSERT INTO ops.brakes (tenant_id, engaged, engaged_by, engaged_at, reason) VALUES ($1, true, $2, now(), $3)
       ON CONFLICT (tenant_id) DO UPDATE SET engaged = true, engaged_by = $2, engaged_at = now(), reason = $3, released_by = NULL, released_at = NULL`,
      [tenantId, by, reason]);
    const { rows } = await client.query<{ id: string; seq: string }>(
      "UPDATE ops.actor_ops SET state = 'held' WHERE tenant_id = $1 AND state = 'queued' RETURNING id, seq", [tenantId]);
    const held = rows.sort((a, b) => Number(a.seq) - Number(b.seq)).map((r) => r.id);
    const base = { tenantId, component: COMPONENT, env: ctx.env, sim: ctx.sim ?? false };
    const brk = newCorrelationId("brk");
    await append(client, { ...base, eventType: "brakes.engaged", actorIdentity: `human:${by}`, correlation: { brk }, payload: { reason, held: held.length } });
    for (const id of held) await append(client, { ...base, eventType: "actor.op.held", actorIdentity: "svc:core-brakes", correlation: { op: id, brk }, payload: { op_id: id } });
    await client.query("SELECT pg_notify($1, $2)", [CHANNEL, JSON.stringify({ tenantId, engaged: true })]);
    return { held, state: await current(client, tenantId) };
  }, "tamam_app");
}

/** Release: held ops go back to `queued` keeping their original `seq`, so the Actor resumes them in order. */
export async function release(client: pg.ClientBase, tenantId: string, by: string, ctx: BrakesCtx): Promise<{ resumed: string[]; state: BrakesState }> {
  return withTenant(client, tenantId, async () => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('ops.brakes:' || $1, 0))", [tenantId]);
    const before = await current(client, tenantId);
    if (!before.engaged) return { resumed: [], state: before };
    await client.query("UPDATE ops.brakes SET engaged = false, released_by = $2, released_at = now() WHERE tenant_id = $1", [tenantId, by]);
    const { rows } = await client.query<{ id: string; seq: string }>(
      "UPDATE ops.actor_ops SET state = 'queued' WHERE tenant_id = $1 AND state = 'held' RETURNING id, seq", [tenantId]);
    const resumed = rows.sort((a, b) => Number(a.seq) - Number(b.seq)).map((r) => r.id);
    await append(client, { tenantId, component: COMPONENT, env: ctx.env, sim: ctx.sim ?? false, eventType: "brakes.released", actorIdentity: `human:${by}`, correlation: { brk: newCorrelationId("brk") }, payload: { resumed } });
    await client.query("SELECT pg_notify($1, $2)", [CHANNEL, JSON.stringify({ tenantId, engaged: false })]);
    return { resumed, state: await current(client, tenantId) };
  }, "tamam_app");
}

/** Server-sent-events frame for the banner every mode shows (INV-6 "state visible in every mode"). */
export function sseFrame(s: Pick<BrakesState, "tenantId" | "engaged">): string {
  return `event: brakes\ndata: ${JSON.stringify({ tenantId: s.tenantId, engaged: s.engaged })}\n\n`;
}

/**
 * LISTEN on the brakes channel with a dedicated connection and emit SSE frames (`frame`) and parsed states (`state`).
 * The api's SSE fan-out subscribes here; the Actor uses `onBrakes` the same way.
 */
export class BrakesFeed extends EventEmitter {
  private constructor(private readonly conn: pg.Client) {
    super();
  }

  static async open(connectionString: string): Promise<BrakesFeed> {
    const conn = new pg.Client({ connectionString });
    await conn.connect();
    const feed = new BrakesFeed(conn);
    conn.on("notification", (n) => {
      if (n.channel !== CHANNEL || !n.payload) return;
      const s = JSON.parse(n.payload) as { tenantId: string; engaged: boolean };
      feed.emit("state", s);
      feed.emit("frame", sseFrame(s));
    });
    await conn.query(`LISTEN ${CHANNEL}`);
    return feed;
  }

  async close(): Promise<void> {
    await this.conn.end();
  }
}
