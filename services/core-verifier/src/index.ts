/**
 * @tamam/core-verifier — read-back verification (S1-03; FR-SC-7, AC-1). Safety core: no LLM client (INV-4).
 *
 * For a `done` mail.send op: read the sent item through the Totul READ port by its external ref and compare sender,
 * recipient set, subject and body hash with the sealed canonical payload. Writes `ops.verifications` and
 * `verify.ok` / `verify.failed` in one transaction. After `maxAttempts` failures it raises a critical alert
 * (`ops.alerts` + `alert.raised`) and calls the optional alert hook. It uses only the read port, so it behaves the
 * same on TotulSim and on the real tenant (real tenant: PENDING-REAL).
 */
import { createHash } from "node:crypto";
import { append, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import type { TotulCalendarRead, TotulMailRead } from "@tamam/totul-port/read";
import type pg from "pg";

export const COMPONENT = "core-verifier" as const;
export const VERIFIER_IDENTITY = "system:verifier" as const;

export interface Alert { tenantId: string; kind: string; severity: "warning" | "critical"; detail: Record<string, unknown> }
export type AlertHook = (a: Alert) => void | Promise<void>;

export interface VerifierDeps {
  client: pg.ClientBase;
  mail: Pick<TotulMailRead, "getSentItem">;
  /** Needed for `calendar.create_event` ops (S1-12). */
  calendar?: Pick<TotulCalendarRead, "getEvent">;
  env: AuditEnv;
  sim: boolean;
  maxAttempts?: number;
  onAlert?: AlertHook;
}
export interface VerifyOpResult { outcome: "ok" | "failed"; attempt: number; mismatches: string[]; alerted: boolean }

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const norm = (xs: string[]) => [...new Set(xs.map((x) => x.toLowerCase()))].sort();

interface OpRow { state: string; op: string; external_ref: string | null; approval_id: string; canonical: Record<string, unknown> }

/** Compare a mail op's sealed (or flow-rendered) content with the sent item read back through the READ port. */
async function checkMail(deps: VerifierDeps, op: OpRow, mismatches: string[]): Promise<Record<string, unknown>> {
  const item = await deps.mail.getSentItem({ kind: "mail", id: op.external_ref! });
  if (!item) { mismatches.push("sent item not found"); return {}; }
  const want = op.canonical as { from: string; to: string[]; cc?: string[]; subject: string; body: string; attachments?: { name: string; mime: string; sha256: string }[] };
  if (item.from.toLowerCase() !== want.from.toLowerCase()) mismatches.push("from");
  if (JSON.stringify(norm(item.to)) !== JSON.stringify(norm([...want.to, ...(want.cc ?? [])]))) mismatches.push("recipients");
  if (item.subject !== want.subject) mismatches.push("subject");
  if (item.bodySha256 !== sha(want.body)) mismatches.push("body");
  // E8-S2: the attachments read back must be exactly the sealed ones (name, type, sha256, in order).
  const gotAtt = (item.attachments ?? []).map((a) => `${a.name}|${a.mime}|${a.sha256}`);
  const wantAtt = (want.attachments ?? []).map((a) => `${a.name}|${a.mime}|${a.sha256}`);
  if (JSON.stringify(gotAtt) !== JSON.stringify(wantAtt)) mismatches.push("attachments");
  return { id: item.id, from: item.from, to: norm(item.to), subject: item.subject, body_sha256: item.bodySha256, ...(wantAtt.length ? { attachment_sha256: (item.attachments ?? []).map((a) => a.sha256) } : {}) };
}

/** Compare an event op's sealed content with the event read back (organizer, attendees, title, time, location). */
async function checkEvent(deps: VerifierDeps, op: OpRow, mismatches: string[]): Promise<Record<string, unknown>> {
  if (!deps.calendar) { mismatches.push("no calendar read port"); return {}; }
  const ev = await deps.calendar.getEvent({ kind: "event", id: op.external_ref! });
  if (!ev) { mismatches.push("event not found"); return {}; }
  const want = op.canonical as { organizer: string; attendees: string[]; title: string; start: string; end: string; roomId: string | null };
  if (ev.organizer !== want.organizer) mismatches.push("organizer");
  if (JSON.stringify(norm(ev.attendees)) !== JSON.stringify(norm(want.attendees))) mismatches.push("attendees");
  if (ev.title !== want.title) mismatches.push("title");
  if (new Date(ev.start).toISOString() !== want.start || new Date(ev.end).toISOString() !== want.end) mismatches.push("time");
  if ((ev.roomId ?? null) !== (want.roomId ?? null)) mismatches.push("location");
  return { id: ev.ref.id, organizer: ev.organizer, attendees: norm(ev.attendees), title: ev.title, start: new Date(ev.start).toISOString(), roomId: ev.roomId ?? null };
}

/** Verify any done op (mail.send, mail.send_template, calendar.create_event) by reading it back. */
export async function verifyOp(deps: VerifierDeps, tenantId: string, opId: string): Promise<VerifyOpResult> {
  const c = deps.client;
  const tx = <T>(fn: () => Promise<T>) => withTenant(c, tenantId, fn, "tamam_app");
  const { op, attempt } = await tx(async () => {
    const { rows } = await c.query<OpRow>(
      `SELECT o.state, o.op, o.external_ref, o.approval_id, COALESCE(o.content, a.canonical) AS canonical
         FROM ops.actor_ops o JOIN ops.approvals a ON a.id = o.approval_id WHERE o.id = $1 AND o.tenant_id = $2`, [opId, tenantId]);
    const prev = await c.query<{ n: number }>("SELECT count(*)::int AS n FROM ops.verifications WHERE op_id = $1", [opId]);
    return { op: rows[0], attempt: prev.rows[0]!.n + 1 };
  });
  if (!op) throw new Error(`unknown op ${opId}`);
  const mismatches: string[] = [];
  let observed: Record<string, unknown> = {};
  if (op.state !== "done" || !op.external_ref) mismatches.push(`op state ${op.state}`);
  else observed = op.op === "calendar.create_event" ? await checkEvent(deps, op, mismatches) : await checkMail(deps, op, mismatches);
  const outcome = mismatches.length === 0 ? "ok" : "failed";
  const alerted = outcome === "failed" && attempt >= (deps.maxAttempts ?? 2);
  const alert: Alert = { tenantId, kind: "verify.failed", severity: "critical", detail: { op_id: opId, attempts: attempt, mismatches } };
  await tx(async () => {
    await c.query("INSERT INTO ops.verifications (op_id, attempt, outcome, observed) VALUES ($1, $2, $3, $4)",
      [opId, attempt, outcome, JSON.stringify({ ...observed, mismatches })]);
    await append(c, {
      tenantId, component: COMPONENT, eventType: `verify.${outcome}`, actorIdentity: VERIFIER_IDENTITY, env: deps.env, sim: deps.sim,
      correlation: { op: opId, apv: op.approval_id }, payload: { op_id: opId, op: op.op, attempt, mismatches },
    });
    if (alerted) {
      await c.query("INSERT INTO ops.alerts (tenant_id, kind, severity, detail) VALUES ($1, $2, $3, $4)", [tenantId, alert.kind, alert.severity, JSON.stringify(alert.detail)]);
      await append(c, { tenantId, component: COMPONENT, eventType: "alert.raised", actorIdentity: VERIFIER_IDENTITY, env: deps.env, sim: deps.sim,
        correlation: { op: opId }, payload: { kind: alert.kind, op_id: opId } });
    }
  });
  if (alerted) await deps.onAlert?.(alert);
  return { outcome, attempt, mismatches, alerted };
}

/** S1-03 name, kept: mail ops are verified by `verifyOp`. */
export const verifyMailOp = verifyOp;
