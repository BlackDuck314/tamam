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
import type { TotulMailRead } from "@tamam/totul-port/read";
import type pg from "pg";

export const COMPONENT = "core-verifier" as const;
export const VERIFIER_IDENTITY = "system:verifier" as const;

export interface Alert { tenantId: string; kind: string; severity: "warning" | "critical"; detail: Record<string, unknown> }
export type AlertHook = (a: Alert) => void | Promise<void>;

export interface VerifierDeps {
  client: pg.ClientBase;
  mail: Pick<TotulMailRead, "getSentItem">;
  env: AuditEnv;
  sim: boolean;
  maxAttempts?: number;
  onAlert?: AlertHook;
}
export interface VerifyOpResult { outcome: "ok" | "failed"; attempt: number; mismatches: string[]; alerted: boolean }

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const norm = (xs: string[]) => [...new Set(xs.map((x) => x.toLowerCase()))].sort();

export async function verifyMailOp(deps: VerifierDeps, tenantId: string, opId: string): Promise<VerifyOpResult> {
  const c = deps.client;
  const tx = <T>(fn: () => Promise<T>) => withTenant(c, tenantId, fn, "tamam_app");
  const { op, attempt } = await tx(async () => {
    const { rows } = await c.query<{ op: string; state: string; external_ref: string | null; approval_id: string; canonical: { from: string; to: string[]; cc?: string[]; subject: string; body: string } }>(
      `SELECT o.op, o.state, o.external_ref, o.approval_id, a.canonical FROM ops.actor_ops o JOIN ops.approvals a ON a.id = o.approval_id
        WHERE o.id = $1 AND o.tenant_id = $2`, [opId, tenantId]);
    const prev = await c.query<{ n: number }>("SELECT count(*)::int AS n FROM ops.verifications WHERE op_id = $1", [opId]);
    return { op: rows[0], attempt: prev.rows[0]!.n + 1 };
  });
  if (!op) throw new Error(`unknown op ${opId}`);
  const mismatches: string[] = [];
  let observed: Record<string, unknown> = {};
  if (op.state !== "done" || !op.external_ref) mismatches.push(`op state ${op.state}`);
  else {
    const item = await deps.mail.getSentItem({ kind: "mail", id: op.external_ref });
    if (!item) mismatches.push("sent item not found");
    else {
      const want = op.canonical;
      observed = { id: item.id, from: item.from, to: norm(item.to), subject: item.subject, body_sha256: item.bodySha256 };
      if (item.from.toLowerCase() !== want.from.toLowerCase()) mismatches.push("from");
      if (JSON.stringify(norm(item.to)) !== JSON.stringify(norm([...want.to, ...(want.cc ?? [])]))) mismatches.push("recipients");
      if (item.subject !== want.subject) mismatches.push("subject");
      if (item.bodySha256 !== sha(want.body)) mismatches.push("body");
    }
  }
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
