/**
 * T-OBS-03 / FR-OB-2: the metric views on a FIXTURE audit log with KNOWN answers (exact values).
 * The log is written through the real append() (so it is a valid chain) for three tenants:
 *   ten_obs_pilot  env pilot,   sim false — counts;
 *   ten_obs_sbx    env sandbox, sim true  — never a real run;
 *   ten_obs_pilot  env pilot,   sim true  — a simulated event on the pilot tenant: never a real run.
 */
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type pg from "pg";
import { append, verifyChain, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";

const P = "ten_obs_pilot";
const S = "ten_obs_sbx";
const X = "a".repeat(64);
const Y = "b".repeat(64);
const Z = "c".repeat(64);
let db: Awaited<ReturnType<typeof freshDatabase>>;
let c: pg.Client;
const HOUR = 3600_000;
const now = Date.now();

interface E { type: string; corr: Record<string, string>; payload?: Record<string, unknown>; ts: Date | string; env?: AuditEnv; sim?: boolean }
async function log(tenant: string, events: E[], env: AuditEnv = "pilot", sim = false): Promise<void> {
  await withTenant(c, tenant, async () => {
    for (const e of events) {
      await append(c, { tenantId: tenant, component: "fixture", eventType: e.type, actorIdentity: "system:fixture", env: e.env ?? env, sim: e.sim ?? sim,
        ts: new Date(e.ts), correlation: e.corr, payload: (e.payload ?? {}) as never });
    }
  }, "tamam_app");
}
const asAuditor = <T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) =>
  withTenant(c, P, () => c.query<T>(sql, params), "tamam_auditor").then((r) => r.rows);

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  c = db.client;
  const vok = (corr: Record<string, string>, op: string, attempt: number, ts: Date | string): E => ({ type: "verify.ok", corr, payload: { op_id: corr["op"], op, attempt }, ts });
  const vfail = (corr: Record<string, string>, op: string, attempt: number, ts: Date | string): E => ({ type: "verify.failed", corr, payload: { op_id: corr["op"], op, attempt }, ts });

  // ---- real runs (pilot) ----
  await log(P, [
    // Loop thr_L1: two verify.ok(flow.activate) on the same thread → counted once.
    { type: "mail.received", corr: { thr: "thr_L1" }, ts: "2026-12-01T08:00:00Z" },
    vok({ thr: "thr_L1", op: "op_L1a" }, "flow.activate", 1, "2026-12-01T12:00:00Z"),
    vok({ thr: "thr_L1", op: "op_L1b" }, "flow.activate", 1, "2026-12-02T12:00:00Z"),
    // Loop thr_L2: verified on the second attempt → still a loop run.
    { type: "mail.received", corr: { thr: "thr_L2" }, ts: "2026-12-03T09:00:00Z" },
    vfail({ thr: "thr_L2", op: "op_L2" }, "flow.activate", 1, "2026-12-03T10:00:00Z"),
    vok({ thr: "thr_L2", op: "op_L2" }, "flow.activate", 2, "2026-12-03T10:05:00Z"),
    // Thread thr_L3 never verified → not a run. Thread thr_L4 verified a mail.send only → not a loop run.
    vfail({ thr: "thr_L3", op: "op_L3" }, "flow.activate", 1, "2026-12-04T10:00:00Z"),
    vok({ thr: "thr_L4", op: "op_L4" }, "mail.send", 1, "2026-12-04T11:00:00Z"),
    // Operation run_O1: invite verified, course completed (twice) → counted once, by course.completed.
    { type: "person.joined", corr: { run: "run_O1", person: "per_o1" }, ts: "2026-01-05T07:00:00Z" },
    vok({ run: "run_O1", op: "op_O1" }, "mail.send", 1, "2026-01-05T08:00:00Z"),
    { type: "course.completed", corr: { run: "run_O1" }, ts: "2026-01-06T15:00:00Z" },
    { type: "course.completed", corr: { run: "run_O1" }, ts: "2026-01-07T15:00:00Z" },
    // run_O2: invite verified 10 days ago, no completion → counted after 72 h.
    vok({ run: "run_O2", op: "op_O2" }, "mail.send", 1, new Date(now - 240 * HOUR)),
    // run_O3: invite verified 1 h ago → not yet.
    vok({ run: "run_O3", op: "op_O3" }, "mail.send", 1, new Date(now - HOUR)),
    // run_O4: completion posted but the invite never verified → not a run.
    vfail({ run: "run_O4", op: "op_O4" }, "mail.send", 1, "2026-01-08T08:00:00Z"),
    { type: "course.completed", corr: { run: "run_O4" }, ts: "2026-01-09T08:00:00Z" },
    // A simulated loop on the pilot tenant → excluded.
    { ...vok({ thr: "thr_SIM", op: "op_SIM" }, "flow.activate", 1, "2026-12-05T10:00:00Z"), sim: true },
  ]);
  // Sandbox: a complete loop and a completed operation run → excluded.
  await log(S, [
    vok({ thr: "thr_S1", op: "op_S1a" }, "flow.activate", 1, "2026-12-01T10:00:00Z"),
    vok({ run: "run_S1", op: "op_S1b" }, "mail.send", 1, "2026-01-01T10:00:00Z"),
    { type: "course.completed", corr: { run: "run_S1" }, ts: "2026-01-02T10:00:00Z" },
  ], "sandbox", true);

  // ---- unapproved actions ----
  await log(P, [
    { type: "approval.sealed", corr: { apv: "apv_A1" }, payload: { content_sha256: X }, ts: "2026-12-06T10:00:00Z" },
    { type: "actor.op.done", corr: { apv: "apv_A1", op: "op_A1" }, payload: { payload_sha256: X }, ts: "2026-12-06T10:01:00Z" },   // ok
    { type: "actor.op.done", corr: { apv: "apv_A2", op: "op_A2" }, payload: { payload_sha256: X }, ts: "2026-12-06T10:02:00Z" },   // no seal
    { type: "approval.sealed", corr: { apv: "apv_A3" }, payload: { content_sha256: Y }, ts: "2026-12-06T10:03:00Z" },
    { type: "actor.op.done", corr: { apv: "apv_A3", op: "op_A3" }, payload: { payload_sha256: Z }, ts: "2026-12-06T10:04:00Z" },   // hash differs
    { type: "actor.op.done", corr: { apv: "apv_A4", op: "op_A4" }, payload: { payload_sha256: X }, ts: "2026-12-06T10:05:00Z" },   // seal comes later
    { type: "approval.sealed", corr: { apv: "apv_A4" }, payload: { content_sha256: X }, ts: "2026-12-06T10:06:00Z" },
    { type: "actor.op.done", corr: { apv: "apv_A5", op: "op_A5" }, payload: { payload_sha256: X }, ts: "2026-12-06T10:07:00Z" },   // sealed in another tenant
    { type: "reconciler.unexplained_action", corr: { ext: "msg_X1", rec: "rec_1" }, payload: { external_ref: "msg_X1" }, ts: "2026-12-06T10:08:00Z" },
  ]);
  await log(S, [
    { type: "approval.sealed", corr: { apv: "apv_A5" }, payload: { content_sha256: X }, ts: "2026-12-06T09:00:00Z" },
    { type: "reconciler.unexplained_action", corr: { ext: "msg_S9", rec: "rec_2" }, payload: { external_ref: "msg_S9" }, ts: "2026-12-06T11:00:00Z" },
  ], "sandbox", true);

  // ---- verify rate ----
  const exec = (op: string, ts: string): E => ({ type: "actor.op.executing", corr: { op, apv: `apv_${op}` }, ts });
  await log(P, [
    exec("op_V1", "2026-12-07T09:00:00Z"), vok({ op: "op_V1" }, "mail.send", 1, "2026-12-07T09:01:00Z"),
    exec("op_V2", "2026-12-07T10:00:00Z"), vfail({ op: "op_V2" }, "mail.send", 1, "2026-12-07T10:01:00Z"), vok({ op: "op_V2" }, "mail.send", 2, "2026-12-07T10:05:00Z"),
    exec("op_V3", "2026-12-07T11:00:00Z"), vfail({ op: "op_V3" }, "mail.send", 1, "2026-12-07T11:01:00Z"), vfail({ op: "op_V3" }, "mail.send", 2, "2026-12-07T11:05:00Z"),
    exec("op_V4", "2026-12-07T12:00:00Z"),
    exec("op_V5", "2026-12-08T09:00:00Z"), vok({ op: "op_V5" }, "mail.send", 1, "2026-12-08T09:01:00Z"),
  ]);
  await log(S, [exec("op_SV", "2026-12-07T09:00:00Z"), vok({ op: "op_SV" }, "mail.send", 1, "2026-12-07T09:01:00Z")], "sandbox", true);
});
afterAll(async () => db?.drop());

describe("fixture audit log", () => {
  it("is a valid chain for both tenants", async () => {
    expect((await verifyChain(c, P)).ok).toBe(true);
    expect((await verifyChain(c, S)).ok).toBe(true);
  });
});

describe("metrics.v_real_runs (§9.1)", () => {
  it("counts exactly 2 loop runs and 2 operation runs on the pilot tenant; sandbox and sim excluded", async () => {
    const rows = await asAuditor<{ tenant_id: string; run_kind: string; run_ref: string; started_at: Date; completed_at: Date; completed_by: string; view_version: number }>(
      "SELECT * FROM metrics.v_real_runs ORDER BY run_kind, run_ref");
    expect(rows.map((r) => [r.tenant_id, r.run_kind, r.run_ref, r.completed_by, r.view_version])).toEqual([
      [P, "loop", "thr_L1", "verify.ok(flow.activate)", 1],
      [P, "loop", "thr_L2", "verify.ok(flow.activate)", 1],
      [P, "operation", "run_O1", "course.completed", 1],
      [P, "operation", "run_O2", "invite verified + 72h", 1],
    ]);
    const byRef = Object.fromEntries(rows.map((r) => [r.run_ref, r]));
    expect(byRef["thr_L1"]!.started_at.toISOString()).toBe("2026-12-01T08:00:00.000Z");
    expect(byRef["thr_L1"]!.completed_at.toISOString()).toBe("2026-12-01T12:00:00.000Z");
    expect(byRef["thr_L2"]!.completed_at.toISOString()).toBe("2026-12-03T10:05:00.000Z");
    expect(byRef["run_O1"]!.started_at.toISOString()).toBe("2026-01-05T07:00:00.000Z");
    expect(byRef["run_O1"]!.completed_at.toISOString()).toBe("2026-01-06T15:00:00.000Z");
    expect(byRef["run_O2"]!.completed_at.getTime()).toBe(new Date(now - 240 * HOUR + 72 * HOUR).getTime());
    const [n] = await asAuditor<{ loop: number; operation: number }>(
      "SELECT count(*) FILTER (WHERE run_kind = 'loop')::int AS loop, count(*) FILTER (WHERE run_kind = 'operation')::int AS operation FROM metrics.v_real_runs");
    expect(n).toEqual({ loop: 2, operation: 2 });
  });
});

describe("metrics.v_unapproved_actions (INV-7)", () => {
  it("lists exactly the 4 unsealed ops and the reconciler finding on pilot, plus the sandbox finding", async () => {
    const rows = await asAuditor<{ tenant_id: string; source: string; ref: string; env: string; sim: boolean; view_version: number }>(
      "SELECT tenant_id, source, ref, env, sim, view_version FROM metrics.v_unapproved_actions ORDER BY tenant_id, source, ref");
    expect(rows).toEqual([
      { tenant_id: P, source: "actor_op_without_seal", ref: "op_A2", env: "pilot", sim: false, view_version: 1 },
      { tenant_id: P, source: "actor_op_without_seal", ref: "op_A3", env: "pilot", sim: false, view_version: 1 },
      { tenant_id: P, source: "actor_op_without_seal", ref: "op_A4", env: "pilot", sim: false, view_version: 1 },
      { tenant_id: P, source: "actor_op_without_seal", ref: "op_A5", env: "pilot", sim: false, view_version: 1 },
      { tenant_id: P, source: "reconciler_unexplained", ref: "msg_X1", env: "pilot", sim: false, view_version: 1 },
      { tenant_id: S, source: "reconciler_unexplained", ref: "msg_S9", env: "sandbox", sim: true, view_version: 1 },
    ]);
  });
});

describe("metrics.v_verify_rate (§8 verified first attempt)", () => {
  it("pilot: 5 ops started, 2 verified first attempt, 3 eventually → 0.4000; sandbox separate: 1/1", async () => {
    const rows = await asAuditor<Record<string, unknown>>(
      "SELECT tenant_id, env, sim, ops, verified_first_attempt, verified_any, first_attempt_rate::text AS rate, from_ts, to_ts, view_version FROM metrics.v_verify_rate ORDER BY tenant_id");
    expect(rows).toEqual([
      { tenant_id: P, env: "pilot", sim: false, ops: 5, verified_first_attempt: 2, verified_any: 3, rate: "0.4000",
        from_ts: new Date("2026-12-07T09:00:00Z"), to_ts: new Date("2026-12-08T09:00:00Z"), view_version: 1 },
      { tenant_id: S, env: "sandbox", sim: true, ops: 1, verified_first_attempt: 1, verified_any: 1, rate: "1.0000",
        from_ts: new Date("2026-12-07T09:00:00Z"), to_ts: new Date("2026-12-07T09:00:00Z"), view_version: 1 },
    ]);
  });
});

describe("grants", () => {
  it("the auditor reads the views; the app and policy roles cannot", async () => {
    for (const role of ["tamam_app", "tamam_policy"]) {
      await expect(withTenant(c, P, () => c.query("SELECT 1 FROM metrics.v_unapproved_actions"), role)).rejects.toThrow(/permission denied/);
    }
  });
});
