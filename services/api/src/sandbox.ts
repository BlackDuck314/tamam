/**
 * Sandbox deployment of the api (S1-25, S1-10): the sandbox tenant (fixture v1 + TotulSim, FR-JS-1) wired through the
 * REAL platform services: S1-08 auth + roles, the S1-07 brain service (recipient directory, user resolution), the
 * S1-06 model gateway (drafter, passed in as a `ModelCaller`), policy, approval, Actor, Verifier, and a TamRuntime
 * (passed in). There are no fakes on this path (dependency-cruiser `no-fakes-in-prod`): tests and the web E2E inject
 * the gateway on its local fake provider and the FakeRuntime from their own test code.
 *
 * Not the pilot deployment: there the Actor runs in its own process with the write identity, keys come from the vault
 * and Totul is the real tenant (PENDING-REAL S0-01/S0-08).
 */
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBrain, type Brain } from "@tamam/brain";
import { generateSigningKey } from "@tamam/canonical/seal";
import { brainRecipientDirectory, createComposer, gatewayDrafter, serialiser, type Composer } from "@tamam/composer";
import { createActor } from "@tamam/core-actor";
import { createDesigner, gatewayFlowDrafter, type Designer } from "@tamam/flow-designer";
import { brainService, createFlowRuntime } from "@tamam/flow-runtime";
import { registerPolicyVersion } from "@tamam/core-policy";
import { loadFixture, readFixture } from "@tamam/db";
import type { ModelCaller } from "@tamam/model-gateway/client";
import { loadRules } from "@tamam/policy-rules";
import type { TamRuntime } from "@tamam/tam-runtime-port";
import { createTotulSim, seedFromFixture, type TotulSim } from "@tamam/totul-sim";
import pg from "pg";
import { devLocal, type Mode } from "./auth.js";
import { issueApprovalLink } from "./links.js";
import { createApiServer } from "./http.js";
import { sessionCodec } from "./session.js";
import { createTamHub, type TamHub } from "./tam.js";

/** Sandbox "today": Tue 1 Dec 2026, 09:40 Asia/Dubai (the fixture's week; a fixed clock keeps screenshots stable). */
export const SANDBOX_NOW = new Date("2026-12-01T05:40:00.000Z");

export interface SandboxApiOptions {
  /** A migrated, empty database (the deploy role ran `migrate`). */
  dbUrl: string;
  tenantId?: string;
  mode: Exclude<Mode, "pilot">;
  /** The model gateway (HTTP client in a deployment). */
  model: ModelCaller;
  runtime: TamRuntime;
  /** Session cookie HMAC key (≥ 32 bytes), from the vault or generated per process. */
  sessionKey: Buffer;
  tenantDomains?: string[];
  now?: () => Date;
}

export interface SandboxApi { server: Server; sim: TotulSim; brain: Brain; tam: TamHub; designer: Designer; tenantId: string; close(): Promise<void> }

/** The course site of the sandbox course (deployment config; the only origin a flow template may link to). */
export const SANDBOX_COURSE_SITE = "https://course.example.test/";

export async function createSandboxApi(o: SandboxApiOptions): Promise<SandboxApi> {
  const tenantId = o.tenantId ?? "ten_sandbox";
  const now = o.now ?? (() => SANDBOX_NOW);
  const env = o.mode === "test" ? "test" as const : "sandbox" as const;
  const clients: pg.Client[] = [];
  const conn = async () => { const c = new pg.Client({ connectionString: o.dbUrl }); await c.connect(); clients.push(c); return c; };

  const setup = await conn();
  const fixture = readFixture();
  const rules = loadRules();
  await loadFixture(setup, tenantId);
  await registerPolicyVersion(setup, rules, "human:usr_it_admin");
  // Actor allow-list (IT admin config for the sandbox tenant): tenant people may mail/invite tenant people.
  for (const p of fixture.people) {
    await setup.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1,'mail.send','sender',$2), ($1,'calendar.create_event','sender',$3), ($1,'calendar.create_event','recipient',$3)", [tenantId, p.email, p.id]);
  }
  await setup.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1,'mail.send','recipient_domain','example.test')", [tenantId]);

  const sim = createTotulSim({ seed: seedFromFixture(fixture), session: tenantId, sitesDir: mkdtempSync(join(tmpdir(), "tamam-sandbox-sites-")), webhookKey: Buffer.from("sim-only-sandbox-webhook-key-not-a-secret"), now });
  // Generated per process, never stored: the sandbox has no vault.
  const approvalKey = generateSigningKey("svc:core-approval", "apv-sandbox-1");
  const linkKey = generateSigningKey("svc:api", "link-sandbox-1");
  const flowGateKey = generateSigningKey("svc:flow-gate", "flow-sandbox-1");
  const actor = createActor({ client: await conn(), totul: sim.write, trusted: [approvalKey.trusted, flowGateKey.trusted], env, sim: true, now });
  const brain = createBrain({ client: await conn(), env, sim: true, now });
  const userBrain = createBrain({ client: await conn(), env, sim: true, now });
  const composerClient = await conn();
  const serial = serialiser();
  const directory = brainRecipientDirectory({ brain, tenantId, tenantDomains: o.tenantDomains ?? ["example.test"] });
  const drafter = gatewayDrafter({ model: o.model, tenantId });
  const composers = new Map<string, Composer>();
  const composerFor = (u: { personId: string; displayName: string }): Composer => {
    let c = composers.get(u.personId);
    if (!c) {
      c = createComposer({ client: composerClient, tenantId, owner: { id: u.personId, name: u.displayName }, read: sim.read, actor, approvalKey: approvalKey.signing, rules, directory, drafter, env, sim: true, now, serial });
      composers.set(u.personId, c);
    }
    return c;
  };
  // S1-14: the automation designer on the S1-13 flow runtime (drafter = gateway flow_drafter role).
  const pool = new pg.Pool({ connectionString: o.dbUrl, max: 3 });
  const flowBrain = createBrain({ client: await conn(), env, sim: true, now });
  const runtime = createFlowRuntime({ pool, actor, flowGateKey: flowGateKey.signing, completionKey: randomBytes(32), rules, env, sim: true, clock: { now }, brain: brainService(flowBrain), directory: sim.read.directory });
  const linkCtx = { client: await conn(), env, sim: true, now };
  const designer = createDesigner({
    client: await conn(), tenantId, runtime, brain: flowBrain, drafter: gatewayFlowDrafter({ model: o.model, tenantId }), rules, env, sim: true,
    courseSite: SANDBOX_COURSE_SITE, today: fixture.anchor_date, now,
    // The other approvers get a signed one-tap link (S1-08); in the sandbox the token is also shown in the judge console.
    notifyApprover: async (approvalId, approverId) => ({ token: (await issueApprovalLink(linkCtx, linkKey.signing, { tenantId, approvalId, approverId })).token }),
  });
  const tam = createTamHub({ runtime: o.runtime, client: await conn(), rules, env, sim: true });
  const server = createApiServer({
    mode: o.mode, tenantId, auth: devLocal(o.mode), brain: userBrain, sessions: sessionCodec(o.sessionKey),
    links: { client: await conn(), env, sim: true, now }, linkKeys: [linkKey.trusted], tam, composerFor, designer,
  });
  return {
    server, sim, brain, tam, designer, tenantId,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      for (const c of clients) await c.end();
      await pool.end();
    },
  };
}
