/**
 * Designer test world: fresh DB + fixture v1 + policy v1, the brain SERVICE, the model gateway (flow_drafter role →
 * the "deepseek" fake provider on 127.0.0.1), the S1-13 flow runtime, TotulSim + Actor. Fictitious data only; no real
 * model is called.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { inject } from "vitest";
import { createBrain, type Brain } from "@tamam/brain";
import { generateSigningKey } from "@tamam/canonical/seal";
import { createActor } from "@tamam/core-actor";
import { registerPolicyVersion } from "@tamam/core-policy";
import { loadFixture, readFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { brainService, createFlowRuntime, type FlowRuntime } from "@tamam/flow-runtime";
import { createGateway, parseRoutingConfig, type ModelCaller } from "@tamam/model-gateway";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider } from "@tamam/model-gateway/testing";
import { loadRules } from "@tamam/policy-rules";
import { createTotulSim, seedFromFixture } from "@tamam/totul-sim";
import { createDesigner, gatewayFlowDrafter, type Designer, type DesignerUser } from "../src/index.js";

export const fixture = readFixture();
export const rules = loadRules();
export const TODAY = fixture.anchor_date;
export const SITE = "https://course.example.test/";
export const NOOR: DesignerUser = { personId: "per_noor", displayName: "Noor Haddad", domains: ["training"], actionTypes: ["calendar.create_event", "flow.activate", "mail.send", "mail.send_template", "site.publish"] };
export const LEILA: DesignerUser = { personId: "per_leila", displayName: "Leila Farouk", domains: ["payroll"], actionTypes: ["mail.send"] };

export interface World {
  db: Awaited<ReturnType<typeof freshDatabase>>;
  tenant: string;
  designer: Designer;
  rt: FlowRuntime;
  brain: Brain;
  /** flow_drafter → this fake provider. Push replies (strings or functions) to script the model. */
  model: FakeProvider;
  links: { approvalId: string; approverId: string }[];
  q<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, args?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

export async function world(tenant: string, opts: { model?: ModelCaller } = {}): Promise<World> {
  const db = await freshDatabase(inject("pgUrl"));
  await loadFixture(db.client, tenant);
  await registerPolicyVersion(db.client, rules, "human:usr_it_admin");
  const clients: pg.Client[] = [];
  const conn = async () => { const c = new pg.Client({ connectionString: db.url }); await c.connect(); clients.push(c); return c; };
  const sim = createTotulSim({ seed: seedFromFixture(fixture), session: tenant, sitesDir: mkdtempSync(join(tmpdir(), "tamam-des-sites-")), webhookKey: Buffer.from("sim-only-test-key-not-a-secret") });
  const flowGateKey = generateSigningKey("svc:flow-gate", "flow-des-1");
  const actor = createActor({ client: await conn(), totul: sim.write, trusted: [flowGateKey.trusted], env: "test", sim: true });
  const brain = createBrain({ client: await conn(), env: "test", sim: true });
  const pool = new pg.Pool({ connectionString: db.url, max: 3 });
  const rt = createFlowRuntime({ pool, actor, flowGateKey: flowGateKey.signing, completionKey: Buffer.from("completion-des-test-key-not-a-secret"), rules, env: "test", sim: true, brain: brainService(brain) });
  const providers = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
  const gateway = createGateway({ client: await conn(), config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: providers[0]!.url, moonshot: providers[1]!.url, local: providers[2]!.url }), env: "test", sim: true });
  const links: World["links"] = [];
  const designer = createDesigner({
    client: await conn(), tenantId: tenant, runtime: rt, brain, drafter: gatewayFlowDrafter({ model: opts.model ?? gateway, tenantId: tenant }), rules, env: "test", sim: true,
    courseSite: SITE, today: TODAY,
    notifyApprover: async (approvalId, approverId) => { links.push({ approvalId, approverId }); return {}; },
  });
  return {
    db, tenant, designer, rt, brain, model: providers[0]!, links,
    async q(sql, args = []) { return (await db.client.query(sql, args)).rows; },
    async close() {
      await Promise.all(providers.map((p) => p.close()));
      await pool.end();
      for (const c of clients) await c.end();
      await db.drop();
    },
  };
}
