/**
 * @tamam/core-actor — the Actor (S1-03; FR-SC-6, FR-TA-2, INV-1, INV-4, INV-6, INV-8).
 * No LLM client (INV-4). The only service allowed to import @tamam/totul-port/write (dependency-cruiser).
 *
 * Preconditions, all checked before any external effect, in this order:
 *  1. envelope signature valid under a trusted key                → `bad_envelope`
 *  2. issuer is the approval service or the flow gate (T-ARCH-02) → `caller_not_allowed`
 *  3. op supported, envelope not expired                          → `unsupported_op` / `expired`
 *  4. approval exists for this tenant/op and is sealed            → `missing_seal`; seal not expired → `expired`
 *  4b. flow-gate envelopes (S1-13, INV-11): the approval is STANDING, bound to the envelope's flow version, which is
 *      active and carries it; the op is in the version's catalogue and the content is a rendering of one of the
 *      version's sealed templates (@tamam/templates)                → `missing_seal` / `unsupported_op` / `not_in_flow_version`
 *  5. contentHash(content) = envelope hash (= sealed hash for one-shot) → `hash_mismatch`
 *  5b. attachments (E8-S2, approval-service mail only): the stored bytes for each sealed attachment sha256 exist and
 *      re-hash to it (a file swapped after sealing is refused, and re-checked at execution) → `attachment_mismatch`
 *  6. sender and every recipient on ops.actor_allowlist           → `not_allow_listed`
 *  7. idempotency: same key → same result and no second send; another envelope over a consumed one-shot seal → `replayed`
 *  8. brakes clear at execution time, else the op is held (INV-6)
 * Refusals are audited (`actor.op.refused`); a refusal whose envelope cannot be authenticated is audited on the
 * reserved `_unattributed` chain so an attacker cannot write into a tenant's chain. Accepted ops are recorded in
 * ops.actor_ops together with their audit event. What is sent is re-read from the sealed canonical payload in the DB.
 */
import { createHash } from "node:crypto";
import { append, newCorrelationId, type AuditEnv } from "@tamam/audit";
import { verifyEnvelope, type TrustedKey } from "@tamam/canonical/seal";
import { withTenant } from "@tamam/db";
import { matchTemplate, type MessageTemplate } from "@tamam/templates";
import { TotulError, eventContentHash, mailContentHash, type ExternalRef, type SealedEvent, type SealedMail } from "@tamam/totul-port";
import type { TotulWrite } from "@tamam/totul-port/write";
import type pg from "pg";

export const COMPONENT = "core-actor" as const;
export const ACTOR_IDENTITY = "svc:core-actor" as const;
/** INV-8 / T-ARCH-02: the only identities whose envelopes the Actor executes. */
export const ALLOWED_CALLERS = ["svc:core-approval", "svc:flow-gate"] as const;
export const UNATTRIBUTED_TENANT = "_unattributed";

/** The write capabilities the Actor is constructed with (write identity only). */
export type ActorTotulPort = TotulWrite;

export type Refusal = "bad_envelope" | "caller_not_allowed" | "expired" | "missing_seal" | "hash_mismatch" | "not_allow_listed" | "replayed" | "unsupported_op"
  | "not_in_flow_version" | "attachment_mismatch";
/** Ops the Actor executes. `mail.send_template` comes only from the flow gate; the others only from the approval service. */
export const SUPPORTED_OPS = ["mail.send", "mail.send_template", "calendar.create_event"] as const;
export type SupportedOp = (typeof SUPPORTED_OPS)[number];
export type SubmitResult =
  | { status: "done"; opId: string; externalRef: string; deduplicated: boolean }
  | { status: "held"; opId: string }
  | { status: "queued"; opId: string }
  | { status: "refused"; reason: Refusal; detail: string }
  | { status: "failed"; opId: string; error: string };

export interface MailContent { from: string; to: string[]; cc: string[]; subject: string; body: string }
/** E8-S2: mail content with sealed attachment references (the bytes are bound by their sha256). */
export interface MailWithAttachments extends MailContent { attachments?: { name: string; mime: string; sha256: string }[] }
/** E8-S2: where the Actor reads the bytes of a sealed attachment (the deck exports store). It re-hashes them itself. */
export interface AttachmentStore { bytes(tenantId: string, sha256: string): Promise<Uint8Array | null> }
/** Event content as sealed (S1-12): brain person ids, canonical ISO-8601 UTC times, room id or null (video call). */
export interface EventContent { organizer: string; attendees: string[]; title: string; start: string; end: string; roomId: string | null }
export type OpContent = MailContent | MailWithAttachments | EventContent;

const isEvent = (op: string) => op === "calendar.create_event";
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const toSealedEvent = (e: EventContent): Omit<SealedEvent, "contentSha256"> => ({
  organizer: e.organizer, attendees: e.attendees, title: e.title, start: new Date(e.start), end: new Date(e.end), ...(e.roomId ? { roomId: e.roomId } : {}),
});
/** The one content hash per op (decision a): the Totul port's hash functions. Null if the content has the wrong shape. */
export function opContentHash(op: string, content: unknown): string | null {
  const c = content as Record<string, unknown> | null;
  if (!c || typeof c !== "object") return null;
  const strs = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");
  if (isEvent(op)) {
    const e = c as unknown as EventContent;
    if (typeof e.organizer !== "string" || !strs(e.attendees) || typeof e.title !== "string" || !ISO.test(String(e.start)) || !ISO.test(String(e.end))
      || !(e.roomId === null || typeof e.roomId === "string")) return null;
    return eventContentHash(toSealedEvent(e));
  }
  const m = c as unknown as MailWithAttachments;
  if (typeof m.from !== "string" || !strs(m.to) || !strs(m.cc ?? []) || typeof m.subject !== "string" || typeof m.body !== "string") return null;
  if (m.attachments !== undefined && !(Array.isArray(m.attachments) && m.attachments.every((a) => a && typeof a.name === "string" && typeof a.mime === "string" && typeof a.sha256 === "string" && /^[0-9a-f]{64}$/.test(a.sha256)))) return null;
  return mailContentHash(m);
}

export interface ActorOptions {
  client: pg.ClientBase;
  totul: ActorTotulPort;
  /** Public keys the Actor trusts. The issuer allow-list (ALLOWED_CALLERS) applies on top. */
  trusted: readonly TrustedKey[];
  env: AuditEnv;
  sim: boolean;
  now?: () => Date;
  /** E8-S2: required to send mail with attachments; without it such ops are refused (`attachment_mismatch`). */
  attachments?: AttachmentStore;
}

interface EnvelopePayload {
  [k: string]: string | number;
  op_id: string; tenant_id: string; op: string; approval_id: string; payload_sha256: string; idempotency_key: string; exp: number;
  /** Flow-gate envelopes only: the flow version (and run) the op belongs to. */
  flow_version_id: string;
  run_id: string;
}

export interface Actor {
  /** Validate and record an op, then execute it. With `{ defer: true }` it is only queued (a worker runs `drain`). */
  submit(envelope: unknown, content: OpContent, opts?: { defer?: boolean }): Promise<SubmitResult>;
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

  /** Load and re-hash every sealed attachment; null if any is missing or its bytes do not hash to the seal. */
  async function attachmentBytes(tenantId: string, content: MailWithAttachments): Promise<{ name: string; mime: string; sha256: string; bytes: Uint8Array }[] | null> {
    const out = [];
    for (const a of content.attachments ?? []) {
      const bytes = o.attachments ? await o.attachments.bytes(tenantId, a.sha256) : null;
      if (!bytes || createHash("sha256").update(bytes).digest("hex") !== a.sha256) return null;
      out.push({ name: a.name, mime: a.mime, sha256: a.sha256, bytes });
    }
    return out;
  }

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
      const op = await c.query<{ state: string; op: string; idempotency_key: string; canonical: OpContent; content_sha256: Buffer; payload_sha256: Buffer;
        external_ref: string | null; approval_id: string; refusal: string | null; kind: string }>(
        `SELECT o.state, o.op, o.idempotency_key, o.external_ref, o.payload_sha256, o.approval_id, o.refusal, a.kind,
                COALESCE(o.content, a.canonical) AS canonical, a.content_sha256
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
      // Re-derive the hash from the stored bytes at execution time (INV-1), not from anything the caller sent.
      // One-shot: the sealed payload must still hash to the seal. Standing: the op's rendered content to its own hash.
      const h = opContentHash(row.op, row.canonical);
      if (h !== row.payload_sha256.toString("hex") || (row.kind === "one_shot" && !row.payload_sha256.equals(row.content_sha256))) {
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
    const sha = row.payload_sha256.toString("hex");
    try {
      // The Totul call is idempotent on the key, so a crash between send and commit re-sends nothing.
      let ref: ExternalRef;
      if (isEvent(row.op)) {
        ref = await o.totul.calendar.createEvent({ ...toSealedEvent(row.canonical as EventContent), contentSha256: sha }, row.idempotency_key);
      } else {
        const m = row.canonical as MailWithAttachments;
        const atts = await attachmentBytes(tenantId, m);
        if (!atts) throw new TotulError("hash_mismatch", "attachment_mismatch: stored attachment bytes no longer match the seal");
        const mail: SealedMail = { from: m.from, to: m.to, cc: m.cc ?? [], subject: m.subject, body: m.body, ...(atts.length ? { attachments: atts } : {}), contentSha256: sha };
        ref = await o.totul.mail.send(mail, row.idempotency_key);
      }
      await tx(tenantId, async () => {
        await c.query("UPDATE ops.actor_ops SET state = 'done', external_ref = $2, done_at = $3 WHERE id = $1", [opId, ref.id, now()]);
        await audit(tenantId, "actor.op.done", { op_id: opId, external_ref: ref.id, payload_sha256: sha }, { op: opId, apv: row.approval_id });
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
      const corr: Record<string, string> = { op: p.op_id, apv: p.approval_id, ...(isStr(p.run_id) ? { run: p.run_id } : {}) };
      if (!(SUPPORTED_OPS as readonly string[]).includes(p.op)) return refuse(t, "unsupported_op", p.op, corr);
      const fromFlowGate = v.iss === "svc:flow-gate";
      // mail.send_template exists only inside activated flows; flows only ever send templates in v0.
      if (fromFlowGate !== (p.op === "mail.send_template")) return refuse(t, "unsupported_op", `${p.op} from ${v.iss}`, corr);
      if (fromFlowGate && !isStr(p.flow_version_id)) return refuse(t, "bad_envelope", "flow-gate envelope without flow_version_id", corr);
      if (p.exp * 1000 <= now().getTime()) return refuse(t, "expired", "envelope expired", corr);

      const { existing, a, allow, fv } = await tx(t, async () => ({
        existing: (await c.query<{ id: string; state: string; approval_id: string }>(
          "SELECT id, state, approval_id FROM ops.actor_ops WHERE tenant_id = $1 AND idempotency_key = $2", [t, p.idempotency_key])).rows[0],
        a: (await c.query<{ state: string; op: string; kind: string; flow_version_id: string | null; content_sha256: Buffer; expires_at: Date }>(
          "SELECT state, op, kind, flow_version_id, content_sha256, expires_at FROM ops.approvals WHERE id = $1 AND tenant_id = $2", [p.approval_id, t])).rows[0],
        allow: (await c.query<{ target_kind: string; target: string }>(
          "SELECT target_kind, target FROM ops.actor_allowlist WHERE tenant_id = $1 AND op = $2", [t, p.op])).rows,
        fv: fromFlowGate ? (await c.query<{ state: string; standing_approval_id: string | null; sha256: Buffer; definition: { blocks?: { kind?: string; op?: string }[]; templates?: Record<string, MessageTemplate> } }>(
          "SELECT state, standing_approval_id, sha256, definition FROM flow.flow_versions WHERE id = $1 AND tenant_id = $2", [p.flow_version_id, t])).rows[0] : undefined,
      }));
      if (existing && existing.approval_id !== p.approval_id) return refuse(t, "replayed", "idempotency key belongs to another approval", corr);
      const wantKind = fromFlowGate ? "standing" : "one_shot";
      const wantOp = fromFlowGate ? "flow.activate" : p.op;
      if (!a || a.state !== "sealed" || a.op !== wantOp || a.kind !== wantKind) return refuse(t, "missing_seal", a ? `approval is ${a.state} ${a.kind} ${a.op}` : "no such approval", corr);
      if (a.expires_at.getTime() <= now().getTime()) return refuse(t, "expired", "seal expired", corr);
      const sealed = a.content_sha256.toString("hex");
      const actual = opContentHash(p.op, content);
      if (fromFlowGate) {
        // INV-11: the standing seal covers exactly this version, and the version is live under it.
        if (!fv || a.flow_version_id !== p.flow_version_id || fv.standing_approval_id !== p.approval_id || fv.sha256.toString("hex") !== sealed) {
          return refuse(t, "missing_seal", "standing approval not bound to this flow version", corr);
        }
        if (fv.state !== "active") return refuse(t, "missing_seal", `flow version is ${fv.state}`, corr);
        const templates = Object.values(fv.definition.templates ?? {});
        if (!(fv.definition.blocks ?? []).some((b) => b.kind === "action" && b.op === p.op) || !templates.some((tpl) => matchTemplate(tpl, content as MailContent))) {
          return refuse(t, "not_in_flow_version", "content is not a rendering of a sealed template of this version", corr);
        }
        if (!actual || p.payload_sha256 !== actual) return refuse(t, "hash_mismatch", `content ${String(actual).slice(0, 12)} != envelope ${p.payload_sha256.slice(0, 12)}`, corr);
      } else if (!actual || p.payload_sha256 !== sealed || actual !== sealed) {
        return refuse(t, "hash_mismatch", `content ${String(actual).slice(0, 12)} != seal ${sealed.slice(0, 12)}`, corr);
      }
      const atts = isEvent(p.op) ? undefined : (content as MailWithAttachments).attachments;
      if (atts?.length) {
        if (fromFlowGate) return refuse(t, "not_in_flow_version", "flow templates carry no attachments", corr);
        if (!(await attachmentBytes(t, content as MailWithAttachments))) return refuse(t, "attachment_mismatch", "a sealed attachment is missing or its bytes do not hash to the sealed sha256", corr);
      }

      const lc = (s: string) => s.toLowerCase();
      const ok = (kind: "sender" | "recipient", addr: string) => allow.some((r) => r.target_kind === kind && lc(r.target) === lc(addr))
        || (kind === "recipient" && allow.some((r) => r.target_kind === "recipient_domain" && lc(addr).endsWith(`@${lc(r.target)}`)));
      const [sender, rcpts] = isEvent(p.op)
        ? [(content as EventContent).organizer, (content as EventContent).attendees]
        : [(content as MailContent).from, [...(content as MailContent).to, ...((content as MailContent).cc ?? [])]];
      const bad = [...(ok("sender", sender) ? [] : [sender]), ...rcpts.filter((r) => !ok("recipient", r))];
      if (bad.length) return refuse(t, "not_allow_listed", `not allow-listed: ${bad.join(", ")}`, corr);
      const payloadSha = fromFlowGate ? actual! : sealed;

      if (existing) return opts.defer ? { status: existing.state === "held" ? "held" : "queued", opId: existing.id } : execute(t, existing.id);
      try {
        await tx(t, async () => {
          await c.query(
            `INSERT INTO ops.actor_ops (id, tenant_id, op, approval_id, idempotency_key, payload_sha256, envelope, issuer, state, sim, created_at, run_id, content, flow_version_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'queued',$9,$10,$11,$12,$13)`,
            [p.op_id, t, p.op, p.approval_id, p.idempotency_key, Buffer.from(payloadSha, "hex"), JSON.stringify(envelope), v.iss, o.sim, now(),
              isStr(p.run_id) ? p.run_id : null, fromFlowGate ? JSON.stringify(content) : null, fromFlowGate ? p.flow_version_id : null]);
          await audit(t, "actor.op.accepted", { op_id: p.op_id, op: p.op, issuer: v.iss, payload_sha256: payloadSha, idempotency_key: p.idempotency_key }, corr);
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
