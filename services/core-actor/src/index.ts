/**
 * @tamam/core-actor — the Actor (S1-03; FR-SC-6, FR-TA-2, INV-1, INV-4, INV-6, INV-8).
 * No LLM client (INV-4). The only service allowed to import @tamam/totul-port/write (dependency-cruiser).
 *
 * Preconditions, all checked before any external effect, in this order:
 *  1. envelope signature valid under a trusted key                → `bad_envelope`
 *  2. issuer is the approval service or the flow gate (T-ARCH-02) → `caller_not_allowed`
 *  3. op supported, envelope not expired                          → `unsupported_op` / `expired`
 *  4. approval exists for this tenant/op and is sealed            → `missing_seal`; seal not expired → `expired`
 *  5. mailContentHash(content) = envelope hash = sealed hash      → `hash_mismatch`
 *  6. sender and every recipient on ops.actor_allowlist           → `not_allow_listed`
 *  7. idempotency: same key → same result and no second send; another envelope over a consumed one-shot seal → `replayed`
 *  8. brakes clear at execution time, else the op is held (INV-6)
 * Refusals are audited (`actor.op.refused`); a refusal whose envelope cannot be authenticated is audited on the
 * reserved `_unattributed` chain so an attacker cannot write into a tenant's chain. Accepted ops are recorded in
 * ops.actor_ops together with their audit event. What is sent is re-read from the sealed canonical payload in the DB.
 */
import { append, newCorrelationId, type AuditEnv } from "@tamam/audit";
import { verifyEnvelope, type TrustedKey } from "@tamam/canonical/seal";
import { withTenant } from "@tamam/db";
import { TotulError, mailContentHash, type SealedMail } from "@tamam/totul-port";
import type { TotulWrite } from "@tamam/totul-port/write";
import type pg from "pg";

export const COMPONENT = "core-actor" as const;
export const ACTOR_IDENTITY = "svc:core-actor" as const;
/** INV-8 / T-ARCH-02: the only identities whose envelopes the Actor executes. */
export const ALLOWED_CALLERS = ["svc:core-approval", "svc:flow-gate"] as const;
export const UNATTRIBUTED_TENANT = "_unattributed";

/** The write capabilities the Actor is constructed with (write identity only). */
export type ActorTotulPort = TotulWrite;

export type Refusal = "bad_envelope" | "caller_not_allowed" | "expired" | "missing_seal" | "hash_mismatch" | "not_allow_listed" | "replayed" | "unsupported_op";
export type SubmitResult =
  | { status: "done"; opId: string; externalRef: string; deduplicated: boolean }
  | { status: "held"; opId: string }
  | { status: "queued"; opId: string }
  | { status: "refused"; reason: Refusal; detail: string }
  | { status: "failed"; opId: string; error: string };

export interface MailContent { from: string; to: string[]; cc: string[]; subject: string; body: string }

export interface ActorOptions {
  client: pg.ClientBase;
  totul: ActorTotulPort;
  /** Public keys the Actor trusts. The issuer allow-list (ALLOWED_CALLERS) applies on top. */
  trusted: readonly TrustedKey[];
  env: AuditEnv;
  sim: boolean;
  now?: () => Date;
}

interface EnvelopePayload {
  [k: string]: string | number;
  op_id: string; tenant_id: string; op: string; approval_id: string; payload_sha256: string; idempotency_key: string; exp: number;
}

export interface Actor {
  /** Validate and record an op, then execute it. With `{ defer: true }` it is only queued (a worker runs `drain`). */
  submit(envelope: unknown, content: MailContent, opts?: { defer?: boolean }): Promise<SubmitResult>;
  /** Execute queued ops for a tenant in FIFO (`seq`) order; stops at the first op the brakes hold. */
  drain(tenantId: string): Promise<SubmitResult[]>;
}

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;
type AuditPayload = Record<string, string | number | boolean | null | string[]>;

export function createActor(o: ActorOptions): Actor {
  const c = o.client;
  const now = () => (o.now ?? (() => new Date()))();
  const tx = <T>(tenantId: string, fn: () => Promise<T>) => withTenant(c, tenantId, fn, "tamam_app");
  const audit = (tenantId: string, eventType: string, payload: AuditPayload, correlation: Record<string, string>) =>
    append(c, { tenantId, component: COMPONENT, eventType, actorIdentity: ACTOR_IDENTITY, env: o.env, sim: o.sim, correlation, payload, ts: now() });

  async function refuse(tenantId: string, reason: Refusal, detail: string, corr: Record<string, string> = { req: newCorrelationId("req") }): Promise<SubmitResult> {
    await tx(tenantId, () => audit(tenantId, "actor.op.refused", { reason, detail }, corr));
    return { status: "refused", reason, detail };
  }

  async function execute(tenantId: string, opId: string): Promise<SubmitResult> {
    // Claim the op under the shared brakes lock. engage() takes it exclusively, so once engage() commits no op can
    // move to `executing`, and an engage waits for any claim already in flight (INV-6 pre-op check).
    const claim = await tx(tenantId, async () => {
      await c.query("SELECT pg_advisory_xact_lock_shared(hashtextextended('ops.brakes:' || $1, 0))", [tenantId]);
      const brakes = await c.query<{ engaged: boolean }>("SELECT engaged FROM ops.brakes WHERE tenant_id = $1", [tenantId]);
      const op = await c.query<{ state: string; idempotency_key: string; canonical: MailContent; content_sha256: Buffer; payload_sha256: Buffer; external_ref: string | null; approval_id: string; refusal: string | null }>(
        `SELECT o.state, o.idempotency_key, o.external_ref, o.payload_sha256, o.approval_id, o.refusal, a.canonical, a.content_sha256
           FROM ops.actor_ops o JOIN ops.approvals a ON a.id = o.approval_id WHERE o.id = $1 AND o.tenant_id = $2 FOR UPDATE OF o`, [opId, tenantId]);
      const row = op.rows[0]!;
      if (row.state === "done") return { kind: "done" as const, ref: row.external_ref! };
      if (row.state === "failed" || row.state === "cancelled" || row.state === "refused") return { kind: "final" as const, error: row.refusal ?? row.state };
      if (brakes.rows[0]?.engaged) {
        if (row.state !== "held") {
          await c.query("UPDATE ops.actor_ops SET state = 'held' WHERE id = $1", [opId]);
          await audit(tenantId, "actor.op.held", { op_id: opId }, { op: opId, apv: row.approval_id });
        }
        return { kind: "held" as const };
      }
      // Re-derive the hash from the sealed bytes at execution time (INV-1), not from anything the caller sent.
      if (mailContentHash(row.canonical) !== row.content_sha256.toString("hex") || !row.payload_sha256.equals(row.content_sha256)) {
        throw new Error(`INV-1: sealed content of ${opId} no longer hashes to its seal`);
      }
      await c.query("UPDATE ops.actor_ops SET state = 'executing' WHERE id = $1", [opId]);
      await audit(tenantId, "actor.op.executing", { op_id: opId }, { op: opId, apv: row.approval_id });
      return { kind: "run" as const, row };
    });
    if (claim.kind === "done") return { status: "done", opId, externalRef: claim.ref, deduplicated: true };
    if (claim.kind === "final") return { status: "failed", opId, error: claim.error };
    if (claim.kind === "held") return { status: "held", opId };
    const { row } = claim;
    const mail: SealedMail = { from: row.canonical.from, to: row.canonical.to, cc: row.canonical.cc, subject: row.canonical.subject, body: row.canonical.body, contentSha256: row.content_sha256.toString("hex") };
    try {
      // The Totul call is idempotent on the key, so a crash between send and commit re-sends nothing.
      const ref = await o.totul.mail.send(mail, row.idempotency_key);
      await tx(tenantId, async () => {
        await c.query("UPDATE ops.actor_ops SET state = 'done', external_ref = $2, done_at = $3 WHERE id = $1", [opId, ref.id, now()]);
        await audit(tenantId, "actor.op.done", { op_id: opId, external_ref: ref.id, payload_sha256: mail.contentSha256 }, { op: opId, apv: row.approval_id });
      });
      return { status: "done", opId, externalRef: ref.id, deduplicated: false };
    } catch (e) {
      const error = e instanceof TotulError ? e.code : String(e);
      await tx(tenantId, async () => {
        await c.query("UPDATE ops.actor_ops SET state = 'failed', refusal = $2 WHERE id = $1", [opId, error]);
        await audit(tenantId, "actor.op.failed", { op_id: opId, error }, { op: opId, apv: row.approval_id });
      });
      return { status: "failed", opId, error };
    }
  }

  return {
    async submit(envelope, content, opts = {}) {
      const v = verifyEnvelope<EnvelopePayload>(envelope, o.trusted);
      if (!v.ok) return refuse(UNATTRIBUTED_TENANT, "bad_envelope", v.reason);
      const p = v.payload;
      if (!(ALLOWED_CALLERS as readonly string[]).includes(v.iss)) return refuse(UNATTRIBUTED_TENANT, "caller_not_allowed", `issuer ${v.iss} may not call the Actor`);
      if (![p.op_id, p.tenant_id, p.op, p.approval_id, p.payload_sha256, p.idempotency_key].every(isStr) || typeof p.exp !== "number") {
        return refuse(UNATTRIBUTED_TENANT, "bad_envelope", "envelope payload incomplete");
      }
      const t = p.tenant_id;
      const corr = { op: p.op_id, apv: p.approval_id };
      if (p.op !== "mail.send") return refuse(t, "unsupported_op", p.op, corr);
      if (p.exp * 1000 <= now().getTime()) return refuse(t, "expired", "envelope expired", corr);

      const { existing, a, allow } = await tx(t, async () => ({
        existing: (await c.query<{ id: string; state: string; approval_id: string }>(
          "SELECT id, state, approval_id FROM ops.actor_ops WHERE tenant_id = $1 AND idempotency_key = $2", [t, p.idempotency_key])).rows[0],
        a: (await c.query<{ state: string; op: string; content_sha256: Buffer; expires_at: Date }>(
          "SELECT state, op, content_sha256, expires_at FROM ops.approvals WHERE id = $1 AND tenant_id = $2", [p.approval_id, t])).rows[0],
        allow: (await c.query<{ target_kind: string; target: string }>(
          "SELECT target_kind, target FROM ops.actor_allowlist WHERE tenant_id = $1 AND op = $2", [t, p.op])).rows,
      }));
      if (existing && existing.approval_id !== p.approval_id) return refuse(t, "replayed", "idempotency key belongs to another approval", corr);
      if (!a || a.state !== "sealed" || a.op !== p.op) return refuse(t, "missing_seal", a ? `approval is ${a.state}` : "no such approval", corr);
      if (a.expires_at.getTime() <= now().getTime()) return refuse(t, "expired", "seal expired", corr);
      const sealed = a.content_sha256.toString("hex");
      const actual = mailContentHash(content);
      if (p.payload_sha256 !== sealed || actual !== sealed) return refuse(t, "hash_mismatch", `content ${actual.slice(0, 12)} != seal ${sealed.slice(0, 12)}`, corr);

      const lc = (s: string) => s.toLowerCase();
      const ok = (kind: "sender" | "recipient", addr: string) => allow.some((r) => r.target_kind === kind && lc(r.target) === lc(addr))
        || (kind === "recipient" && allow.some((r) => r.target_kind === "recipient_domain" && lc(addr).endsWith(`@${lc(r.target)}`)));
      const bad = [...(ok("sender", content.from) ? [] : [content.from]), ...[...content.to, ...content.cc].filter((r) => !ok("recipient", r))];
      if (bad.length) return refuse(t, "not_allow_listed", `not allow-listed: ${bad.join(", ")}`, corr);

      if (existing) return opts.defer ? { status: existing.state === "held" ? "held" : "queued", opId: existing.id } : execute(t, existing.id);
      try {
        await tx(t, async () => {
          await c.query(
            `INSERT INTO ops.actor_ops (id, tenant_id, op, approval_id, idempotency_key, payload_sha256, envelope, issuer, state, sim, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'queued',$9,$10)`,
            [p.op_id, t, p.op, p.approval_id, p.idempotency_key, Buffer.from(sealed, "hex"), JSON.stringify(envelope), v.iss, o.sim, now()]);
          await audit(t, "actor.op.accepted", { op_id: p.op_id, issuer: v.iss, payload_sha256: sealed, idempotency_key: p.idempotency_key }, corr);
        });
      } catch (e) {
        // UNIQUE(approval_id) / PK(op_id): this one-shot seal already authorised another op.
        if ((e as { code?: string }).code === "23505") return refuse(t, "replayed", "seal already consumed by another op", corr);
        throw e;
      }
      return opts.defer ? { status: "queued", opId: p.op_id } : execute(t, p.op_id);
    },

    async drain(tenantId) {
      const out: SubmitResult[] = [];
      for (;;) {
        const next = await tx(tenantId, () => c.query<{ id: string }>(
          "SELECT id FROM ops.actor_ops WHERE tenant_id = $1 AND state IN ('queued', 'executing') ORDER BY seq LIMIT 1", [tenantId]));
        const id = next.rows[0]?.id;
        if (!id) return out;
        const r = await execute(tenantId, id);
        out.push(r);
        if (r.status === "held") return out;
      }
    },
  };
}
