/**
 * Composer test world (S1-25): fixture v1 in Postgres, the brain SERVICE as the recipient directory, the model gateway
 * (composer role) on its local fake provider as the drafter, TotulSim, the Actor and the Verifier. Each component has
 * its own pg connection, as in production. Fictitious data only.
 */
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { generateSigningKey } from "@tamam/canonical/seal";
import { createBrain } from "@tamam/brain";
import { createActor } from "@tamam/core-actor";
import { registerPolicyVersion } from "@tamam/core-policy";
import { loadFixture, readFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { createGateway, parseRoutingConfig } from "@tamam/model-gateway";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider } from "@tamam/model-gateway/testing";
import { loadRules } from "@tamam/policy-rules";
import { createTotulSim, seedFromFixture, type TotulSim } from "@tamam/totul-sim";
import { brainRecipientDirectory, createComposer, gatewayDrafter, type Composer } from "../src/index.js";
import { composerHandler } from "../src/server.js";
import { scriptedDraftReply } from "../src/testing.js";

export const NOW = new Date("2026-12-01T05:40:00.000Z");

export interface ComposerWorld { db: Awaited<ReturnType<typeof freshDatabase>>; composer: Composer; sim: TotulSim; model: FakeProvider; base: string; close(): Promise<void> }

export async function composerWorld(pgUrl: string, tenantId: string): Promise<ComposerWorld> {
  const db = await freshDatabase(pgUrl);
  const fixture = readFixture();
  const rules = loadRules();
  await loadFixture(db.client, tenantId);
  await registerPolicyVersion(db.client, rules, "human:usr_it_admin");
  const noor = fixture.people.find((p) => p.id === "per_noor")!;
  await db.client.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1,'mail.send','sender',$2), ($1,'mail.send','recipient_domain','example.test'), ($1,'calendar.create_event','sender','per_noor')", [tenantId, noor.email]);
  for (const p of fixture.people) await db.client.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1,'calendar.create_event','recipient',$2)", [tenantId, p.id]);
  const clients: pg.Client[] = [];
  const conn = async () => { const c = new pg.Client({ connectionString: db.url }); await c.connect(); clients.push(c); return c; };
  const now = () => NOW;
  const sim = createTotulSim({ seed: seedFromFixture(fixture), session: tenantId, sitesDir: mkdtempSync(join(tmpdir(), "tamam-composer-sites-")), webhookKey: Buffer.from("sim-only-test-key-not-a-secret"), now });
  const approvalKey = generateSigningKey("svc:core-approval", "apv-composer-test");
  const actor = createActor({ client: await conn(), totul: sim.write, trusted: [approvalKey.trusted], env: "test", sim: true, now });
  const brain = createBrain({ client: await conn(), env: "test", sim: true, now });
  const providers = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
  const [ds, ms, lo] = providers;
  // composer role → "moonshot" fake provider; every draft call is answered by the scripted reply.
  for (let i = 0; i < 50; i++) ms!.queue.push(scriptedDraftReply);
  const gateway = createGateway({ client: await conn(), config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: ds!.url, moonshot: ms!.url, local: lo!.url }), env: "test", sim: true });
  const composer = createComposer({
    client: db.client, tenantId, owner: { id: noor.id, name: noor.name }, read: sim.read, actor, approvalKey: approvalKey.signing, rules,
    directory: brainRecipientDirectory({ brain, tenantId, tenantDomains: ["example.test"] }), drafter: gatewayDrafter({ model: gateway, tenantId }),
    env: "test", sim: true, now,
  });
  const h = composerHandler(composer);
  const server: Server = createServer((req, res) => { void h(req, res); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const a = server.address();
  return {
    db, composer, sim, model: ms!, base: `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}/api/composer`,
    async close() {
      await new Promise<void>((r) => server.close(() => r()));
      await Promise.all(providers.map((p) => p.close()));
      for (const c of clients) await c.end();
      await db.drop();
    },
  };
}
