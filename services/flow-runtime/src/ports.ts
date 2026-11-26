/**
 * Ports the flow runtime depends on. Each has a v0 implementation here and a documented later wiring:
 *  - Clock: system clock in the pilot; SimClock in tests and the sandbox (offset/advanceable).
 *  - BrainRead: the S1-07 brain service (`brainService(createBrain(...))`, S1-25): confirmed people, and the
 *    `course.completed` confirmed fact.
 *  - ActorPort: the in-process Actor in v0/tests. Later: the `core` graphile queue in front of the Actor process.
 */
import type { Brain } from "@tamam/brain";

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
/**
 * What the flow runtime reads from (and records in) the brain. Production wiring is `brainService(brain)` over the S1-07
 * brain service (S1-25); there is no direct-SQL brain path any more.
 */
export interface BrainRead {
  /** A confirmed person with a confirmed email, or null (unknown ids are never mailed, INV-2). */
  person(tenantId: string, personId: string): Promise<BrainPerson | null>;
  /** `course.completed` → confirmed brain fact (`system:completion`), idempotent. */
  recordCourseCompleted(tenantId: string, ev: { personId: string; courseVersion: string; runId: string }): Promise<{ created: boolean }>;
  /** The `not_completed` condition reads the confirmed completion fact. */
  hasCompleted(tenantId: string, personId: string, courseVersion: string): Promise<boolean>;
}

/** The brain service (S1-07) as the flow runtime's BrainRead. It runs on the brain's own connection. */
export function brainService(brain: Pick<Brain, "person" | "recordCourseCompleted" | "hasCompleted">): BrainRead {
  return {
    person: async (tenantId, personId) => {
      const p = await brain.person(tenantId, personId);
      return p ? { id: p.id, displayName: p.displayName, email: p.email } : null;
    },
    recordCourseCompleted: async (tenantId, ev) => ({ created: (await brain.recordCourseCompleted(tenantId, ev)).created }),
    hasCompleted: (tenantId, personId, v) => brain.hasCompleted(tenantId, personId, v),
  };
}

export interface ActorSubmitResult { status: "done" | "held" | "queued" | "refused" | "failed"; opId?: string; externalRef?: string; reason?: string; error?: string }
export interface MailContentLike { from: string; to: string[]; cc: string[]; subject: string; body: string }
export interface ActorPort { submit(envelope: unknown, content: MailContentLike): Promise<ActorSubmitResult> }
