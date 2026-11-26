/**
 * Scheduled chain-verify job (S1-22; INV-10; closes S0 deviation 4).
 *
 * The DB trusts the client-computed hash at insert (JCS is not available in SQL), so a wrong or edited row is only
 * caught by re-verification. One cycle re-verifies every tenant's chain (links, hashes, retained bodies) as the
 * read-only `tamam_auditor` role, records the run in `ops.chain_verifications` and, on any failure, raises a critical
 * `audit.chain_tamper` row in `ops.alerts`, then calls the alert hook (the ADR-120 channel plugs in there).
 * The CLI (`verify-job-cli.ts`) exits 2 on tamper so the scheduled pipeline fails visibly too.
 */
import type pg from "pg";
import type { VerifyResult } from "./chain.js";
import { verifyChain } from "./store.js";

export const AUDITOR_ROLE = "tamam_auditor";

export interface ChainCheck { tenantId: string; ok: boolean; events: number; lastSeq: number | null; failure: VerifyResult["failure"] | null }
export interface ChainTamperAlert { tenantId: string; kind: "audit.chain_tamper"; severity: "critical"; failure: VerifyResult["failure"] | null }
export interface VerifyJobResult { checked: ChainCheck[]; tampered: string[] }
export interface VerifyJobOptions {
  /** Defaults to every tenant that has events. */
  tenants?: string[];
  /** Role to verify as (default `tamam_auditor`; pass null to run with the connection's own role). */
  role?: string | null;
  onAlert?: (alert: ChainTamperAlert) => void | Promise<void>;
}

async function asRole<T>(client: pg.ClientBase, role: string | null, fn: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  try {
    if (role) await client.query(`SET LOCAL ROLE "${role.replace(/"/g, '""')}"`);
    const out = await fn();
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}

export async function runChainVerifyJob(client: pg.ClientBase, opts: VerifyJobOptions = {}): Promise<VerifyJobResult> {
  const role = opts.role === undefined ? AUDITOR_ROLE : opts.role;
  const tenants = opts.tenants ?? await asRole(client, role, async () =>
    (await client.query<{ tenant_id: string }>("SELECT DISTINCT tenant_id FROM audit.events ORDER BY 1")).rows.map((r) => r.tenant_id));
  const result: VerifyJobResult = { checked: [], tampered: [] };
  for (const tenantId of tenants) {
    const check = await asRole(client, role, async () => {
      const v = await verifyChain(client, tenantId);
      const { rows } = await client.query<{ n: string; last: string | null }>("SELECT count(*) AS n, max(seq) AS last FROM audit.events WHERE tenant_id = $1", [tenantId]);
      const c: ChainCheck = { tenantId, ok: v.ok, events: Number(rows[0]!.n), lastSeq: rows[0]!.last === null ? null : Number(rows[0]!.last), failure: v.failure ?? null };
      await client.query("INSERT INTO ops.chain_verifications (tenant_id, ok, events, last_seq, failure) VALUES ($1, $2, $3, $4, $5)",
        [tenantId, c.ok, c.events, c.lastSeq, c.failure ? JSON.stringify(c.failure) : null]);
      if (!c.ok) {
        await client.query("INSERT INTO ops.alerts (tenant_id, kind, severity, detail) VALUES ($1, 'audit.chain_tamper', 'critical', $2)",
          [tenantId, JSON.stringify({ failure: c.failure, events: c.events, last_seq: c.lastSeq })]);
      }
      return c;
    });
    result.checked.push(check);
    if (!check.ok) {
      result.tampered.push(tenantId);
      await opts.onAlert?.({ tenantId, kind: "audit.chain_tamper", severity: "critical", failure: check.failure });
    }
  }
  return result;
}
