/**
 * Deck test world: fresh migrated DB, the model gateway (research role → the "deepseek" fake provider on 127.0.0.1)
 * shared by the research desk and the deck, the Research worker on the fictitious fake web, TotulSim's READ port.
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
import { createDesk, gatewayResearchDrafter, type Desk, type DeskView } from "@tamam/research-desk";
import { scriptedResearchReply } from "@tamam/research-desk/testing";
import { createResearchWorker } from "@tamam/research-worker";
import { fakeWeb } from "@tamam/research-worker/testing";
import { createTotulSim, seedFromFixture } from "@tamam/totul-sim";
import { createDeck, gatewayDeckDrafter, type Deck, type DeckUser } from "../src/index.js";
import { isDeckRequest, scriptedDeckReply } from "../src/testing.js";

export const NOOR: DeckUser = { personId: "per_noor", displayName: "Noor Haddad" };
export const KARIM: DeckUser = { personId: "per_karim", displayName: "Karim Mansour" };
export const PROMPT = "What do secure-agent design guides recommend about tool permissions for HR and training tools?";

type Reply = (seen: { body: Record<string, unknown> }) => string;
export interface World {
  db: Awaited<ReturnType<typeof freshDatabase>>;
  tenant: string;
  desk: Desk;
  deck: Deck;
  model: FakeProvider;
  /** Which scripted deck replies the fake provider gives (honest by default). */
  deckReply: { fn: Reply };
  q<T extends pg.QueryResultRow = Record<string, unknown>>(sql: string, args?: unknown[]): Promise<T[]>;
  /** Open the desk, run one prompt, pin `n` clean sources to the first bucket and draft a cited note. */
  prepareDesk(threadId: string, n?: number): Promise<DeskView>;
  close(): Promise<void>;
}

export async function world(tenant: string): Promise<World> {
  const db = await freshDatabase(inject("pgUrl"));
  const fixture = readFixture();
  await loadFixture(db.client, tenant);
  const clients: pg.Client[] = [];
  const conn = async () => { const c = new pg.Client({ connectionString: db.url }); await c.connect(); clients.push(c); return c; };
  const providers = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
  const deckReply: { fn: Reply } = { fn: scriptedDeckReply };
  // The fake provider answers research-role calls by their fixed system prompt (deck vs desk).
  const router: Reply = (seen) => (isDeckRequest(seen) ? deckReply.fn(seen) : scriptedResearchReply(seen));
  for (let i = 0; i < 400; i++) providers[0]!.queue.push(router);
  const gateway = createGateway({ client: await conn(), config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: providers[0]!.url, moonshot: providers[1]!.url, local: providers[2]!.url }), env: "test", sim: true });
  const web = fakeWeb();
  const sim = createTotulSim({ seed: seedFromFixture(fixture), session: tenant, sitesDir: mkdtempSync(join(tmpdir(), "tamam-deck-sites-")), webhookKey: Buffer.from("sim-only-test-key-not-a-secret") });
  const deckRef: { current?: Deck } = {};
  const desk = createDesk({ artefacts: { slidesAffected: (u, t) => (deckRef.current ? deckRef.current.slidesAffected(u, t) : Promise.resolve(null)) }, client: await conn(), tenantId: tenant, worker: createResearchWorker({ search: web, fetch: web }), drafter: gatewayResearchDrafter({ model: gateway, tenantId: tenant }), files: sim.read.files, env: "test", sim: true });
  const deck = createDeck({ client: await conn(), tenantId: tenant, drafter: gatewayDeckDrafter({ model: gateway, tenantId: tenant }), env: "test", sim: true });
  deckRef.current = deck;
  return {
    db, tenant, desk, deck, model: providers[0]!, deckReply,
    async q(sql, args = []) { return (await db.client.query(sql, args)).rows; },
    async prepareDesk(threadId, n = 3) {
      let v = await desk.open(NOOR, { threadId, topic: "New-joiner AI course" });
      v = await desk.addPrompt(NOOR, threadId, PROMPT);
      v = (await desk.runPrompt(NOOR, v.prompts.at(-1)!.id)).view;
      const clean = v.sources.filter((s) => s.kind === "web" && !s.flags.length).slice(0, n);
      for (const s of clean) v = await desk.pin(NOOR, s.id, v.buckets[0]!.id);
      const r = await desk.draftNote(NOOR, v.buckets[0]!.id);
      if (r.status !== "drafted") throw new Error("note not drafted");
      return r.view;
    },
    async close() {
      await Promise.all(providers.map((p) => p.close()));
      for (const c of clients) await c.end();
      await db.drop();
    },
  };
}
