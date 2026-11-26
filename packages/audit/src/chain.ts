import { canonicalize, sha256, type Json } from "@tamam/canonical";

export type AuditEnv = "pilot" | "sandbox" | "test" | "dev" | "ci";

/** One chained audit event as stored and exported. Binary fields are lowercase hex. */
export interface AuditEvent {
  tenantId: string;
  seq: number;
  /** ISO-8601 UTC with millisecond precision. */
  ts: string;
  correlation: { [k: string]: Json };
  component: string;
  eventType: string;
  actorIdentity: string;
  payload: Json;
  /** SHA-256 of the message body kept OUTSIDE the chain (audit.bodies), or null. */
  bodySha256: string | null;
  sim: boolean;
  env: AuditEnv;
  prevHash: string;
  hash: string;
}

export const GENESIS_HASH = "0".repeat(64);

/** The exact record that is hashed: every field except `hash`. */
export function hashInput(e: Omit<AuditEvent, "hash">): string {
  return canonicalize({
    tenantId: e.tenantId, seq: e.seq, ts: e.ts, correlation: e.correlation, component: e.component,
    eventType: e.eventType, actorIdentity: e.actorIdentity, payload: e.payload, bodySha256: e.bodySha256,
    sim: e.sim, env: e.env, prevHash: e.prevHash,
  });
}

/** hash = SHA-256(prev_hash || JCS(row without hash))  (solution-architecture §5.5). */
export function computeHash(e: Omit<AuditEvent, "hash">): string {
  return sha256(Buffer.concat([Buffer.from(e.prevHash, "hex"), Buffer.from(hashInput(e), "utf8")])).toString("hex");
}

export type VerifyFailure =
  | { seq: number; reason: "hash_mismatch" | "prev_link" | "seq_gap" | "tenant_mismatch" | "body_mismatch" };

export interface VerifyResult { ok: boolean; count: number; lastHash: string; failure?: VerifyFailure }

/**
 * Verify a contiguous chain for one tenant. `events` must be ordered by seq and start at
 * `startSeq` (1 for a full chain) with `startPrevHash` (GENESIS for a full chain, or an anchor).
 * Optional `bodies` lets the caller check retained bodies against their in-chain hashes.
 */
export function verifyEvents(
  events: readonly AuditEvent[],
  opts: { startSeq?: number; startPrevHash?: string; bodies?: ReadonlyMap<string, Uint8Array> } = {},
): VerifyResult {
  let expectedSeq = opts.startSeq ?? 1;
  let prev = opts.startPrevHash ?? GENESIS_HASH;
  const tenant = events[0]?.tenantId;
  for (const e of events) {
    const fail = (reason: VerifyFailure["reason"]): VerifyResult => ({ ok: false, count: e.seq - (opts.startSeq ?? 1), lastHash: prev, failure: { seq: e.seq, reason } });
    if (e.tenantId !== tenant) return fail("tenant_mismatch");
    if (e.seq !== expectedSeq) return { ok: false, count: expectedSeq - (opts.startSeq ?? 1), lastHash: prev, failure: { seq: expectedSeq, reason: "seq_gap" } };
    if (e.prevHash !== prev) return fail("prev_link");
    if (computeHash(e) !== e.hash) return fail("hash_mismatch");
    if (e.bodySha256 && opts.bodies?.has(e.bodySha256)) {
      if (sha256(opts.bodies.get(e.bodySha256)!).toString("hex") !== e.bodySha256) return fail("body_mismatch");
    }
    prev = e.hash;
    expectedSeq++;
  }
  return { ok: true, count: events.length, lastHash: prev };
}
