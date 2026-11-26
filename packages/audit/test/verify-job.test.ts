// S1-22: scheduled chain-verify job. A tampered row raises audit.chain_tamper within one cycle; the CLI exits 2.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type pg from "pg";
import { freshDatabase } from "@tamam/db/testing";
import { append, runChainVerifyJob, type ChainTamperAlert } from "../src/index.js";

const run = promisify(execFile);
const PKG = fileURLToPath(new URL("..", import.meta.url));
let db: Awaited<ReturnType<typeof freshDatabase>>;
let c: pg.Client;

async function appendAs(tenantId: string, n: number) {
  await c.query("BEGIN");
  await c.query("SET LOCAL ROLE tamam_app");
  for (let i = 0; i < n; i++) {
    await append(c, { tenantId, component: "core-actor", eventType: "actor.op.done", actorIdentity: "svc:core-actor", env: "test", correlation: { op: `op_${tenantId}_${i}` }, payload: { i }, body: `body ${tenantId} ${i}` });
  }
  await c.query("COMMIT");
}
const cli = async () => {
  try {
    const r = await run("pnpm", ["exec", "tsx", "src/verify-job-cli.ts"], { cwd: PKG, env: { ...process.env, TAMAM_DATABASE_URL: db.url } });
    return { code: 0, out: r.stdout, err: r.stderr };
  } catch (e) {
    const x = e as { code: number; stdout: string; stderr: string };
    return { code: x.code, out: x.stdout, err: x.stderr };
  }
};

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  c = db.client;
  await appendAs("ten_job_a", 5);
  await appendAs("ten_job_b", 3);
});
afterAll(async () => db?.drop());

describe("chain-verify job (S1-22, INV-10)", () => {
  it("a clean cycle records ok for every tenant and raises nothing", async () => {
    const alerts: ChainTamperAlert[] = [];
    const r = await runChainVerifyJob(c, { onAlert: (a) => { alerts.push(a); } });
    expect(r.checked.map((x) => [x.tenantId, x.ok, x.events])).toEqual([["ten_job_a", true, 5], ["ten_job_b", true, 3]]);
    expect(r.tampered).toEqual([]);
    expect(alerts).toEqual([]);
    const { rows } = await c.query("SELECT count(*)::int AS n FROM ops.alerts");
    expect(rows[0].n).toBe(0);
    const cl = await cli();
    expect(cl.code).toBe(0);
    expect(cl.out).toContain("ok   ten_job_a events=5");
  });

  it("runs as tamam_auditor: it can read the chain and record runs but cannot change events", async () => {
    await c.query("BEGIN");
    await c.query("SET LOCAL ROLE tamam_auditor");
    await expect(c.query("UPDATE audit.events SET payload = '{}' WHERE tenant_id = 'ten_job_a'")).rejects.toThrow(/permission denied/);
    await c.query("ROLLBACK");
  });

  it("a tampered row raises a critical audit.chain_tamper alert in the next single cycle, and the CLI exits 2", async () => {
    // A superuser (or anyone who got past the insert-only trigger) edits one payload.
    await c.query("ALTER TABLE audit.events DISABLE TRIGGER events_insert_only");
    await c.query(`UPDATE audit.events SET payload = '{"i": 99}' WHERE tenant_id = 'ten_job_a' AND seq = 3`);
    await c.query("ALTER TABLE audit.events ENABLE TRIGGER events_insert_only");

    const alerts: ChainTamperAlert[] = [];
    const r = await runChainVerifyJob(c, { onAlert: (a) => { alerts.push(a); } });
    expect(r.tampered).toEqual(["ten_job_a"]);
    expect(r.checked.find((x) => x.tenantId === "ten_job_b")?.ok).toBe(true);
    expect(alerts).toEqual([{ tenantId: "ten_job_a", kind: "audit.chain_tamper", severity: "critical", failure: { seq: 3, reason: "hash_mismatch" } }]);
    const { rows } = await c.query("SELECT tenant_id, kind, severity, detail FROM ops.alerts");
    expect(rows).toEqual([{ tenant_id: "ten_job_a", kind: "audit.chain_tamper", severity: "critical", detail: { failure: { seq: 3, reason: "hash_mismatch" }, events: 5, last_seq: 5 } }]);
    const runs = await c.query("SELECT tenant_id, ok FROM ops.chain_verifications ORDER BY id");
    expect(runs.rows.slice(-2)).toEqual([{ tenant_id: "ten_job_a", ok: false }, { tenant_id: "ten_job_b", ok: true }]);

    const cl = await cli();
    expect(cl.code).toBe(2);
    expect(cl.out).toContain("FAIL ten_job_a events=5");
    expect(cl.err).toContain("ALERT audit.chain_tamper tenant=ten_job_a");
  });

  it("a tampered retained body is caught too", async () => {
    // audit.bodies has a CHECK (sha256(body) = sha256), so swapping a body requires dropping that check: the job still sees it.
    await c.query("ALTER TABLE audit.bodies DROP CONSTRAINT IF EXISTS bodies_check");
    await c.query(`UPDATE audit.bodies SET body = convert_to('swapped', 'UTF8') WHERE tenant_id = 'ten_job_b' AND body = convert_to('body ten_job_b 1', 'UTF8')`);
    const r = await runChainVerifyJob(c, { tenants: ["ten_job_b"] });
    expect(r.checked[0]).toMatchObject({ tenantId: "ten_job_b", ok: false, failure: { seq: 2, reason: "body_mismatch" } });
  });
});
