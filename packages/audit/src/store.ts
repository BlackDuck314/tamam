import { randomBytes } from "node:crypto";
import { sha256, type Json } from "@tamam/canonical";
import type pg from "pg";
import { computeHash, verifyEvents, type AuditEnv, type AuditEvent, type VerifyResult } from "./chain.js";

type Queryable = Pick<pg.ClientBase, "query">;

export interface AppendInput {
  tenantId: string;
  component: string;
  eventType: string;
  actorIdentity: string;
  env: AuditEnv;
  correlation?: { [k: string]: Json };
  payload?: Json;
  /** Message body: stored in audit.bodies; only its SHA-256 enters the chain. */
  body?: string | Uint8Array;
  sim?: boolean;
  ts?: Date;
}

/**
 * FR-OB-1: every event carries at least one correlation ID: a prefixed id such as `thr_..`, `run_..`, `apv_..`, `op_..`,
 * `llm_..`, or (for control-plane events with no domain object) a minted `req_..` / `brk_..` / `rec_..`.
 * Mirrored by the `events_correlation_has_id` CHECK (migration 0091).
 */
export const CORRELATION_ID = /^[a-z][a-z0-9]*_[A-Za-z0-9]/;
export function hasCorrelationId(c: { [k: string]: Json } | undefined): boolean {
  return !!c && Object.values(c).some((v) => typeof v === "string" && CORRELATION_ID.test(v));
}
/** Mint a correlation id for an event that has no domain object to correlate on. */
export function newCorrelationId(prefix: "req" | "brk" | "rec" | "prb" | "hlt"): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

/**
 * audit.append — call INSIDE the transaction that makes the state change, so both commit or
 * neither does. Refuses to run outside a transaction block (SAVEPOINT requires one).
 * The tenant's chain head is locked until the caller's transaction ends.
 */
export async function append(client: Queryable, input: AppendInput): Promise<AuditEvent> {
  if (!hasCorrelationId(input.correlation)) {
    throw new Error(`audit.append: ${input.eventType} has no correlation ID (FR-OB-1)`);
  }
  try {
    await client.query("SAVEPOINT tamam_audit_append");
  } catch (e) {
    throw new Error("audit.append must be called inside a transaction (INV-10)", { cause: e });
  }
  try {
    const head = await client.query<{ next_seq: string; prev_hash: Buffer }>("SELECT next_seq, prev_hash FROM audit.head($1)", [input.tenantId]);
    const { next_seq, prev_hash } = head.rows[0]!;
    let bodySha256: string | null = null;
    if (input.body !== undefined) {
      const bytes = typeof input.body === "string" ? Buffer.from(input.body, "utf8") : Buffer.from(input.body);
      const h = sha256(bytes);
      bodySha256 = h.toString("hex");
      await client.query("SELECT audit.put_body($1, $2, $3)", [input.tenantId, h, bytes]);
    }
    const unhashed: Omit<AuditEvent, "hash"> = {
      tenantId: input.tenantId, seq: Number(next_seq), ts: (input.ts ?? new Date()).toISOString(),
      correlation: input.correlation ?? {}, component: input.component, eventType: input.eventType,
      actorIdentity: input.actorIdentity, payload: input.payload ?? {}, bodySha256, sim: input.sim ?? false,
      env: input.env, prevHash: prev_hash.toString("hex"),
    };
    const event: AuditEvent = { ...unhashed, hash: computeHash(unhashed) };
    await client.query("SELECT audit.insert_event($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)", [
      event.tenantId, event.seq, event.ts, JSON.stringify(event.correlation), event.component, event.eventType,
      event.actorIdentity, JSON.stringify(event.payload), bodySha256 ? Buffer.from(bodySha256, "hex") : null,
      event.sim, event.env, Buffer.from(event.prevHash, "hex"), Buffer.from(event.hash, "hex"),
    ]);
    await client.query("RELEASE SAVEPOINT tamam_audit_append");
    return event;
  } catch (e) {
    await client.query("ROLLBACK TO SAVEPOINT tamam_audit_append").catch(() => undefined);
    throw e;
  }
}

interface Row {
  tenant_id: string; seq: string; ts: Date; correlation: { [k: string]: Json }; component: string; event_type: string;
  actor_identity: string; payload: Json; body_sha256: Buffer | null; sim: boolean; env: AuditEnv; prev_hash: Buffer; hash: Buffer;
}

/** Read a tenant's events in seq order (needs SELECT on audit.events, e.g. tamam_auditor). */
export async function readEvents(client: Queryable, tenantId: string, range: { fromSeq?: number; toSeq?: number } = {}): Promise<AuditEvent[]> {
  const { rows } = await client.query<Row>(
    `SELECT * FROM audit.events WHERE tenant_id = $1 AND seq >= $2 AND seq <= $3 ORDER BY seq`,
    [tenantId, range.fromSeq ?? 1, range.toSeq ?? Number.MAX_SAFE_INTEGER],
  );
  return rows.map((r) => ({
    tenantId: r.tenant_id, seq: Number(r.seq), ts: r.ts.toISOString(), correlation: r.correlation, component: r.component,
    eventType: r.event_type, actorIdentity: r.actor_identity, payload: r.payload,
    bodySha256: r.body_sha256 ? r.body_sha256.toString("hex") : null, sim: r.sim, env: r.env,
    prevHash: r.prev_hash.toString("hex"), hash: r.hash.toString("hex"),
  }));
}

/** Verify a tenant's full chain in the database, including any retained bodies. */
export async function verifyChain(client: Queryable, tenantId: string): Promise<VerifyResult> {
  const events = await readEvents(client, tenantId);
  const { rows } = await client.query<{ sha256: Buffer; body: Buffer }>("SELECT sha256, body FROM audit.bodies WHERE tenant_id = $1", [tenantId]);
  return verifyEvents(events, { bodies: new Map(rows.map((r) => [r.sha256.toString("hex"), r.body])) });
}
