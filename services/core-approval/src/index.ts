/**
 * @tamam/core-approval — approval service v0 (S1-03; FR-SC-4, FR-PE-3, INV-1, INV-8).
 * Safety core: no LLM client (INV-4, .dependency-cruiser.cjs).
 *
 * Flow: a policy decision that is not a refusal → `requestApproval` stores the exact canonical payload and its content
 * hash → each required approver signs off through a fixed control → when the last one approves, the approval is
 * `sealed` → `issueOpEnvelope` signs `{op_id, tenant_id, op, approval_id, payload_sha256, idempotency_key, exp}` with the
 * approval service's Ed25519 key. Only such an envelope (or one from the flow gate) moves the Actor (T-ARCH-02).
 *
 * Content hash (Daedalus decision a): for `mail.send` the sealed hash IS the Totul port's `mailContentHash` over
 * `{from,to,cc,subject,body}`, so approval, Actor and Totul share one hash.
 * Every state change and its audit event share one transaction.
 */
import { randomBytes } from "node:crypto";
import { append, type AuditEnv } from "@tamam/audit";
import type { Json } from "@tamam/canonical";
import { signEnvelope, type Envelope, type SigningKey } from "@tamam/canonical/seal";
import { withTenant } from "@tamam/db";
import { mailContentHash } from "@tamam/totul-port";
import type pg from "pg";

export const COMPONENT = "core-approval" as const;
/** The identity that signs op envelopes. The Actor trusts this issuer and the flow gate only (T-ARCH-02). */
export const APPROVAL_ISSUER = "svc:core-approval" as const;
/** Default one-shot approval lifetime: 48 h, matching the signed-link expiry (§6.3; A-7 default pending). */
export const DEFAULT_APPROVAL_TTL_MS = 48 * 3600_000;
/** Default op-envelope lifetime: 15 min, never beyond the seal's own expiry. */
export const DEFAULT_ENVELOPE_TTL_MS = 15 * 60_000;

/** Exact mail content an approver sees and seals: the fields `mailContentHash` covers. */
export interface MailCanonical { from: string; to: string[]; cc: string[]; subject: string; body: string }

export interface OpEnvelopePayload {
  [k: string]: Json;
  op_id: string;
  tenant_id: string;
  op: string;
  approval_id: string;
  payload_sha256: string;
  idempotency_key: string;
  /** Unix seconds. */
  exp: number;
}
export type OpEnvelope = Envelope<OpEnvelopePayload>;

export interface ApprovalCtx { env: AuditEnv; sim?: boolean; now?: () => Date }

export type ApprovalErrorCode = "refused_decision" | "op_mismatch" | "recipients_mismatch" | "not_found" | "not_pending"
  | "not_an_approver" | "not_sealed" | "expired";

export class ApprovalError extends Error {
  constructor(readonly code: ApprovalErrorCode, message: string) {
    super(message);
    this.name = "ApprovalError";
  }
}

const newId = (p: string) => `${p}_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;
const clock = (ctx: ApprovalCtx) => (ctx.now ? ctx.now() : new Date());
const toJson = (m: MailCanonical): { [k: string]: Json } => ({ from: m.from, to: [...m.to], cc: [...m.cc], subject: m.subject, body: m.body });

/** The sealed hash of a mail payload: exactly the Totul port's hash (decision a). */
export const sealedMailHash = (m: MailCanonical): string => mailContentHash(m);

export interface RequestApprovalInput {
  tenantId: string;
  decisionId: string;
  op: "mail.send";
  canonical: MailCanonical;
  ttlMs?: number;
}

export interface Approval { id: string; tenantId: string; state: string; contentSha256: string; requiredApprovers: string[]; expiresAt: Date }

/**
 * Create a pending one-shot approval for a decided request. The canonical recipients must be exactly the confirmed
 * addresses of the decision's recipient ids (INV-2: recipients come from structured brain ids, never from text).
 */
export async function requestApproval(client: pg.ClientBase, input: RequestApprovalInput, ctx: ApprovalCtx): Promise<Approval> {
  return withTenant(client, input.tenantId, async () => {
    const dec = await client.query<{ outcome: string; action_type: string; required_approvers: string[]; request: { recipients?: string[] }; correlation_id: string }>(
      "SELECT outcome, action_type, required_approvers, request, correlation_id FROM ops.decisions WHERE id = $1 AND tenant_id = $2", [input.decisionId, input.tenantId]);
    const d = dec.rows[0];
    if (!d) throw new ApprovalError("not_found", `decision ${input.decisionId}`);
    if (d.outcome === "refuse") throw new ApprovalError("refused_decision", "a refused decision cannot be approved");
    if (d.action_type !== input.op) throw new ApprovalError("op_mismatch", `decision is for ${d.action_type}`);
    const ids = [...new Set(d.request.recipients ?? [])];
    const { rows } = await client.query<{ subject_id: string; email: string }>(
      `SELECT DISTINCT subject_id, lower(object_value #>> '{}') AS email FROM brain.v_confirmed_facts
        WHERE predicate = 'email' AND subject_id = ANY($1)`, [ids]);
    const expected = [...new Set(rows.map((r) => r.email))].sort();
    const actual = [...new Set([...input.canonical.to, ...input.canonical.cc].map((a) => a.toLowerCase()))].sort();
    if (new Set(rows.map((r) => r.subject_id)).size !== ids.length || JSON.stringify(expected) !== JSON.stringify(actual)) {
      throw new ApprovalError("recipients_mismatch", "canonical recipients differ from the decided recipients");
    }
    const now = clock(ctx);
    const canonical = toJson(input.canonical);
    const a: Approval = {
      id: newId("apv"), tenantId: input.tenantId, state: "pending", contentSha256: sealedMailHash(input.canonical),
      requiredApprovers: d.required_approvers, expiresAt: new Date(now.getTime() + (input.ttlMs ?? DEFAULT_APPROVAL_TTL_MS)),
    };
    await client.query(
      `INSERT INTO ops.approvals (id, tenant_id, decision_id, kind, op, content_sha256, canonical, required_approvers, state, expires_at, created_at)
       VALUES ($1,$2,$3,'one_shot',$4,$5,$6,$7,'pending',$8,$9)`,
      [a.id, a.tenantId, input.decisionId, input.op, Buffer.from(a.contentSha256, "hex"), JSON.stringify(canonical), a.requiredApprovers, a.expiresAt, now]);
    await append(client, {
      tenantId: a.tenantId, component: COMPONENT, eventType: "approval.requested", actorIdentity: APPROVAL_ISSUER, env: ctx.env, sim: ctx.sim ?? false,
      // thr links the approval to the thread the policy decision was made in (FR-OB-1).
      correlation: { thr: d.correlation_id, dec: input.decisionId, apv: a.id }, ts: now,
      payload: { approval_id: a.id, op: input.op, content_sha256: a.contentSha256, required_approvers: a.requiredApprovers, expires_at: a.expiresAt.toISOString() },
      body: input.canonical.body,
    });
    return a;
  }, "tamam_app");
}

export interface SignoffInput {
  tenantId: string;
  approvalId: string;
  approverId: string;
  decided: "approve" | "deny";
  channel: "in_app_control" | "signed_link";
  sessionId: string;
  linkJti?: string;
}

/** Record one approver's decision (fixed control or signed link). Seals when every required approver has approved. */
export async function signoff(client: pg.ClientBase, s: SignoffInput, ctx: ApprovalCtx): Promise<Approval> {
  return withTenant(client, s.tenantId, async () => {
    const r = await client.query<{ state: string; required_approvers: string[]; content_sha256: Buffer; expires_at: Date }>(
      "SELECT state, required_approvers, content_sha256, expires_at FROM ops.approvals WHERE id = $1 AND tenant_id = $2 FOR UPDATE", [s.approvalId, s.tenantId]);
    const a = r.rows[0];
    if (!a) throw new ApprovalError("not_found", s.approvalId);
    const now = clock(ctx);
    const sha = a.content_sha256.toString("hex");
    const view = (state: string): Approval => ({ id: s.approvalId, tenantId: s.tenantId, state, contentSha256: sha, requiredApprovers: a.required_approvers, expiresAt: a.expires_at });
    if (a.state !== "pending") throw new ApprovalError("not_pending", `approval is ${a.state}`);
    if (!a.required_approvers.includes(s.approverId)) throw new ApprovalError("not_an_approver", `${s.approverId} is not a required approver`);
    const base = { tenantId: s.tenantId, component: COMPONENT, env: ctx.env, sim: ctx.sim ?? false, correlation: { apv: s.approvalId }, ts: now };
    if (a.expires_at <= now) {
      await client.query("UPDATE ops.approvals SET state = 'expired' WHERE id = $1", [s.approvalId]);
      await append(client, { ...base, eventType: "approval.expired", actorIdentity: APPROVAL_ISSUER, payload: { approval_id: s.approvalId } });
      return view("expired");
    }
    await client.query(
      `INSERT INTO ops.approval_signoffs (approval_id, approver_id, channel, link_jti, decided, decided_at, session_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [s.approvalId, s.approverId, s.channel, s.linkJti ?? null, s.decided, now, s.sessionId]);
    await append(client, {
      ...base, eventType: s.decided === "approve" ? "approval.approved" : "approval.denied", actorIdentity: `human:${s.approverId}`,
      payload: { approval_id: s.approvalId, approver: s.approverId, channel: s.channel, content_sha256: sha },
    });
    if (s.decided === "deny") {
      await client.query("UPDATE ops.approvals SET state = 'denied' WHERE id = $1", [s.approvalId]);
      return view("denied");
    }
    const done = await client.query<{ approver_id: string }>("SELECT approver_id FROM ops.approval_signoffs WHERE approval_id = $1 AND decided = 'approve'", [s.approvalId]);
    const approved = new Set(done.rows.map((x) => x.approver_id));
    if (!a.required_approvers.every((p) => approved.has(p))) return view("pending");
    await client.query("UPDATE ops.approvals SET state = 'sealed', sealed_at = $2 WHERE id = $1", [s.approvalId, now]);
    await append(client, { ...base, eventType: "approval.sealed", actorIdentity: APPROVAL_ISSUER, payload: { approval_id: s.approvalId, content_sha256: sha, approvers: [...approved].sort() } });
    return view("sealed");
  }, "tamam_app");
}

export interface IssueInput { tenantId: string; approvalId: string; idempotencyKey: string; ttlMs?: number }

/** Sign an op envelope for a sealed, unexpired approval (§6.1 step 4). Audited as `approval.envelope_issued`. */
export async function issueOpEnvelope(client: pg.ClientBase, key: SigningKey, input: IssueInput, ctx: ApprovalCtx): Promise<OpEnvelope> {
  return withTenant(client, input.tenantId, async () => {
    const r = await client.query<{ state: string; op: string; content_sha256: Buffer; expires_at: Date }>(
      "SELECT state, op, content_sha256, expires_at FROM ops.approvals WHERE id = $1 AND tenant_id = $2", [input.approvalId, input.tenantId]);
    const a = r.rows[0];
    if (!a) throw new ApprovalError("not_found", input.approvalId);
    if (a.state !== "sealed") throw new ApprovalError("not_sealed", `approval is ${a.state}`);
    const now = clock(ctx);
    if (a.expires_at <= now) throw new ApprovalError("expired", "approval expired before execution");
    const expMs = Math.min(a.expires_at.getTime(), now.getTime() + (input.ttlMs ?? DEFAULT_ENVELOPE_TTL_MS));
    const payload: OpEnvelopePayload = {
      op_id: newId("aop"), tenant_id: input.tenantId, op: a.op, approval_id: input.approvalId,
      payload_sha256: a.content_sha256.toString("hex"), idempotency_key: input.idempotencyKey, exp: Math.floor(expMs / 1000),
    };
    const env = signEnvelope(key, payload);
    await append(client, {
      tenantId: input.tenantId, component: COMPONENT, eventType: "approval.envelope_issued", actorIdentity: key.iss, env: ctx.env, sim: ctx.sim ?? false,
      correlation: { apv: input.approvalId, op: payload.op_id }, ts: now,
      payload: { op_id: payload.op_id, approval_id: input.approvalId, payload_sha256: payload.payload_sha256, idempotency_key: input.idempotencyKey, exp: payload.exp, kid: key.kid },
    });
    return env;
  }, "tamam_app");
}
