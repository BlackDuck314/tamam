/**
 * Ports the flow runtime depends on. Each has a v0 implementation here and a documented later wiring:
 *  - Clock: system clock in the pilot; SimClock in tests and the sandbox (offset/advanceable).
 *  - BrainRead: reads CONFIRMED facts straight from Postgres in v0. Later: the brain service client (S1-07, built in
 *    the platform worktree), same shape.
 *  - ActorPort: the in-process Actor in v0/tests. Later: the `core` graphile queue in front of the Actor process.
 */
import { withTenant } from "@tamam/db";
import type pg from "pg";

export interface Clock { now(): Date }
export const systemClock: Clock = { now: () => new Date() };

/**
 * Advanceable clock for tests and the sandbox. graphile-worker runs with `useNodeTime`, so the hook passed in must
 * make Node's `Date` follow this clock (tests use vitest's fake `Date`); then a job is due exactly when its
 * `run_at` ≤ sim now.
 */
export class SimClock implements Clock {
  private t: number;
  constructor(start: Date, private readonly onSet: (d: Date) => void = () => undefined) {
    this.t = start.getTime();
    onSet(new Date(this.t));
  }
  now(): Date { return new Date(this.t); }
  set(d: Date): void { this.t = d.getTime(); this.onSet(new Date(this.t)); }
  advance(ms: number): void { this.set(new Date(this.t + ms)); }
}

export interface BrainPerson { id: string; displayName: string; email: string }
export interface BrainRead {
  /** A confirmed person with a confirmed email, or null (unknown ids are never mailed, INV-2). */
  person(client: pg.ClientBase, tenantId: string, personId: string): Promise<BrainPerson | null>;
}

/** v0 BrainRead over `brain.v_confirmed_facts` (tenant-scoped, confirmed only, INV-14). */
export const pgBrain: BrainRead = {
  person: (c, tenantId, personId) => withTenant(c, tenantId, async () => {
    const { rows } = await c.query<{ display_name: string; email: string }>(
      `SELECT e.display_name, f.object_value #>> '{}' AS email FROM brain.v_confirmed_facts f
         JOIN brain.entities e ON e.id = f.subject_id AND e.tenant_id = f.tenant_id
        WHERE f.subject_id = $1 AND f.predicate = 'email' AND e.kind = 'person' ORDER BY f.id LIMIT 1`, [personId]);
    const r = rows[0];
    return r ? { id: personId, displayName: r.display_name, email: r.email } : null;
  }, "tamam_app"),
};

export interface ActorSubmitResult { status: "done" | "held" | "queued" | "refused" | "failed"; opId?: string; externalRef?: string; reason?: string; error?: string }
export interface MailContentLike { from: string; to: string[]; cc: string[]; subject: string; body: string }
export interface ActorPort { submit(envelope: unknown, content: MailContentLike): Promise<ActorSubmitResult> }
