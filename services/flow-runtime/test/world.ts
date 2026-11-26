/** Test world: fresh DB + fixture v1 + policy v1 + TotulSim + Actor + flow runtime on a sim clock. Fictitious data only. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { inject, vi } from "vitest";
import { generateSigningKey } from "@tamam/canonical/seal";
import { createBrain, type Brain } from "@tamam/brain";
import { createActor, type Actor } from "@tamam/core-actor";
import { signoff } from "@tamam/core-approval";
import { registerPolicyVersion } from "@tamam/core-policy";
import { loadFixture, readFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { loadRules } from "@tamam/policy-rules";
import { createTotulSim, seedFromFixture, type TotulSim } from "@tamam/totul-sim";
import { SimClock, brainService, createFlowRuntime, installFlowWorker, newJoinerFlow, type FlowDefinition, type FlowRuntimeOptions, type FlowRuntime } from "../src/index.js";

export const fixture = readFixture();
export const rules = loadRules();
export const addr = (id: string) => fixture.people.find((p) => p.id === id)!.email;
export const NOOR = addr("per_noor");
export const flowGateKey = generateSigningKey("svc:flow-gate", "flow-test-1");
export const approvalKey = generateSigningKey("svc:core-approval", "apv-test-1");
export const completionKey = Buffer.from("completion-test-key-not-a-secret-0001");
export const START = new Date("2026-12-01T08:00:00.000Z");

export interface World {
  db: Awaited<ReturnType<typeof freshDatabase>>;
  tenant: string;
  pool: pg.Pool;
  sim: TotulSim;
  actor: Actor;
  actorClient: pg.Client;
  /** The S1-07 brain service on its own connection (S1-25: the runtime reads people and records completions here). */
  brain: Brain;
  clock: SimClock;
  rt: FlowRuntime;
  /** A second runtime instance on a new pool: the process after a forced restart. */
  restart(faults?: FlowRuntimeOptions["faults"]): Promise<FlowRuntime>;
  /** save → request activation → Noor and Karim approve (fixed control) → activate → verify registration. */
  activeFlow(def?: FlowDefinition, flowId?: string): Promise<{ flowId: string; versionId: string; approvalId: string }>;
  q<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, args?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

export async function world(tenant: string, faults?: FlowRuntimeOptions["faults"]): Promise<World> {
  vi.useFakeTimers({ toFake: ["Date"] });
  const clock = new SimClock(START, (d) => vi.setSystemTime(d));
  const db = await freshDatabase(inject("pgUrl"));
  const c = db.client;
  await loadFixture(c, tenant);
  await registerPolicyVersion(c, rules, "human:usr_it_admin");
  await c.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1, 'mail.send_template', 'sender', $2), ($1, 'mail.send_template', 'recipient_domain', 'example.test')", [tenant, NOOR]);
  const sim = createTotulSim({
    seed: seedFromFixture(fixture), session: tenant, sitesDir: mkdtempSync(join(tmpdir(), "tamam-flow-sites-")),
    webhookKey: Buffer.from("sim-only-test-key-not-a-secret"), now: () => clock.now(),
  });
  const actorClient = new pg.Client({ connectionString: db.url });
  await actorClient.connect();
  const actor = createActor({ client: actorClient, totul: sim.write, trusted: [flowGateKey.trusted, approvalKey.trusted], env: "test", sim: true, now: () => clock.now() });
  const brainClient = new pg.Client({ connectionString: db.url });
  await brainClient.connect();
  const brain = createBrain({ client: brainClient, env: "test", sim: true, now: () => clock.now() });
  const pools: pg.Pool[] = [];
  const make = (f?: FlowRuntimeOptions["faults"]) => {
    const pool = new pg.Pool({ connectionString: db.url, max: 3 });
    pools.push(pool);
    return { pool, rt: createFlowRuntime({ pool, actor, flowGateKey: flowGateKey.signing, completionKey, rules, env: "test", sim: true, clock, brain: brainService(brain), directory: sim.read.directory, ...(f ? { faults: f } : {}) }) };
  };
  // Deploy step: graphile-worker is installed by the DB owner (the test superuser here), not by the runtime.
  const owner = new pg.Pool({ connectionString: db.url, max: 1 });
  await installFlowWorker(owner);
  await owner.end();
  const first = make(faults);
  const ctx = { env: "test" as const, sim: true, now: () => clock.now() };
  const w: World = {
    db, tenant, pool: first.pool, sim, actor, actorClient, brain, clock, rt: first.rt,
    async restart(f) { return make(f).rt; },
    async activeFlow(def = newJoinerFlow(), flowId) {
      const saved = await w.rt.saveVersion({ tenantId: tenant, ownerId: "per_noor", definition: def, ...(flowId ? { flowId } : {}) });
      const { approval } = await w.rt.requestActivation(tenant, saved.versionId);
      for (const who of approval.requiredApprovers) {
        await signoff(c, { tenantId: tenant, approvalId: approval.id, approverId: who, decided: "approve", channel: "in_app_control", sessionId: `ses_${who}` }, ctx);
      }
      await w.rt.activate(tenant, saved.versionId, approval.id);
      const reg = await w.rt.verifyRegistration(tenant, saved.versionId);
      if (!reg.ok) throw new Error(`registration failed: ${reg.problems.join("; ")}`);
      return { flowId: saved.flowId, versionId: saved.versionId, approvalId: approval.id };
    },
    async q(sql, args = []) { return (await c.query(sql, args)).rows; },
    async close() {
      for (const p of pools) await p.end();
      await actorClient.end();
      await brainClient.end();
      await db.drop();
      vi.useRealTimers();
    },
  };
  return w;
}

export const sentTo = async (w: World, id: string) => (await w.sim.read.mail.listSentBy(NOOR, new Date(0))).filter((m) => m.to.includes(addr(id)));
export const DAY = 86_400_000;
