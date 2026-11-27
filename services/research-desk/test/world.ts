/**
 * Research-desk test world: fresh migrated DB, the model gateway (research role → the "deepseek" fake provider on
 * 127.0.0.1), the Research worker on the fictitious fake web, TotulSim with one seeded internal file (READ port only).
 * Fictitious data only; no real model or web is called.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { inject } from "vitest";
import { loadFixture, readFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { createGateway, parseRoutingConfig } from "@tamam/model-gateway";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider } from "@tamam/model-gateway/testing";
import { createResearchWorker } from "@tamam/research-worker";
import { fakeWeb, type FakeWeb } from "@tamam/research-worker/testing";
import { createTotulSim, seedFromFixture, type TotulSim } from "@tamam/totul-sim";
import { createDesk, gatewayResearchDrafter, type Desk, type DeskUser } from "../src/index.js";

export const NOOR: DeskUser = { personId: "per_noor", displayName: "Noor Haddad" };
export const KARIM: DeskUser = { personId: "per_karim", displayName: "Karim Mansour" };
export const POLICY_PATH = "/Shared/Training/Acceptable AI use policy.md";
export const POLICY_TEXT = "# Acceptable AI use policy\n\nStaff may use approved AI tools for drafting. Staff must not paste personal data of colleagues into an AI tool. Every agent that acts on email needs a human approval step.";

export interface World {
  db: Awaited<ReturnType<typeof freshDatabase>>;
  tenant: string;
  desk: Desk;
  model: FakeProvider;
  web: FakeWeb;
  sim: TotulSim;
  q<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, args?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

export async function world(tenant: string): Promise<World> {
  const db = await freshDatabase(inject("pgUrl"));
  const fixture = readFixture();
  await loadFixture(db.client, tenant);
  const clients: pg.Client[] = [];
  const conn = async () => { const c = new pg.Client({ connectionString: db.url }); await c.connect(); clients.push(c); return c; };
  const providers = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
  const gateway = createGateway({ client: await conn(), config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: providers[0]!.url, moonshot: providers[1]!.url, local: providers[2]!.url }), env: "test", sim: true });
  const web = fakeWeb();
  const sim = createTotulSim({
    seed: { ...seedFromFixture(fixture), files: [{ path: POLICY_PATH, text: POLICY_TEXT, modifiedAt: new Date("2026-11-02T08:00:00Z") }] },
    session: tenant, sitesDir: mkdtempSync(join(tmpdir(), "tamam-rd-sites-")), webhookKey: Buffer.from("sim-only-test-key-not-a-secret"),
  });
  const desk = createDesk({
    client: await conn(), tenantId: tenant, worker: createResearchWorker({ search: web, fetch: web }), drafter: gatewayResearchDrafter({ model: gateway, tenantId: tenant }),
    files: sim.read.files, fileShortcuts: [POLICY_PATH, "/Shared/Training/missing.md"], env: "test", sim: true,
  });
  return {
    db, tenant, desk, model: providers[0]!, web, sim,
    async q(sql, args = []) { return (await db.client.query(sql, args)).rows; },
    async close() {
      await Promise.all(providers.map((p) => p.close()));
      for (const c of clients) await c.end();
      await db.drop();
    },
  };
}
