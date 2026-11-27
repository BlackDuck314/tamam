/**
 * E2E global setup (S1-25): a throwaway Postgres (Docker, `${TAMAM_TEST_CONTAINER_PREFIX}-*`) and the SANDBOX API
 * (services/api `createSandboxApi`: S1-08 dev-local auth, brain service, policy, approval, Actor, Verifier, TotulSim)
 * on 127.0.0.1:4318. `vite preview` proxies `/api` to it. Test code injects the two non-production pieces: the model
 * gateway on its local fake provider (scripted composer, flow-drafter and research replies), the fictitious fake web for
 * the Research worker, and the FakeRuntime as the resident Tam. E8: the deck service is part of the sandbox api.
 */
import { randomBytes } from "node:crypto";
import { createSandboxApi, type SandboxApi } from "@tamam/api";
import { scriptedDraftReply } from "@tamam/composer/testing";
import { scriptedFlowReply } from "@tamam/flow-designer/testing";
import { freshDatabase, startPostgres } from "@tamam/db/testing";
import { isDeckRequest, scriptedDeckReply } from "@tamam/deck/testing";
import { isResearchRequest, scriptedResearchReply } from "@tamam/research-desk/testing";
import { fakeWeb } from "@tamam/research-worker/testing";
import { createGateway, parseRoutingConfig } from "@tamam/model-gateway";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider } from "@tamam/model-gateway/testing";
import { FakeRuntime } from "@tamam/tam-runtime/testing";
import pg from "pg";

export default async function setup(): Promise<() => Promise<void>> {
  const pgServer = await startPostgres();
  let api: SandboxApi | undefined;
  let db: Awaited<ReturnType<typeof freshDatabase>> | undefined;
  let providers: FakeProvider[] = [];
  let gw: pg.Client | undefined;
  try {
    db = await freshDatabase(pgServer.url);
    providers = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
    for (let i = 0; i < 50; i++) providers[1]!.queue.push(scriptedDraftReply);
    // S1-14 + E7: the flow_drafter and research roles both route to the first provider; scripted replies chosen by the
    // request's fixed system prompt (no real model).
    // E8: the deck drafter uses the research role too (outline + one call per slide).
    for (let i = 0; i < 200; i++) providers[0]!.queue.push((seen) => (isDeckRequest(seen) ? scriptedDeckReply(seen) : isResearchRequest(seen) ? scriptedResearchReply(seen) : scriptedFlowReply(seen)));
    // E7: the Research worker searches a FICTITIOUS in-memory web (example.test hosts, three injected pages).
    const web = fakeWeb();
    gw = new pg.Client({ connectionString: db.url });
    await gw.connect();
    const model = createGateway({ client: gw, config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: providers[0]!.url, moonshot: providers[1]!.url, local: providers[2]!.url }), env: "test", sim: true });
    api = await createSandboxApi({ dbUrl: db.url, mode: "test", model, runtime: new FakeRuntime({ delayMs: 120 }), sessionKey: randomBytes(32), web: { search: web, fetch: web } });
    await new Promise<void>((r) => api!.server.listen(Number(process.env["TAMAM_API_PORT"] ?? 4318), "127.0.0.1", r));
  } catch (e) {
    pgServer.stop();
    throw e;
  }
  return async () => {
    await api?.close();
    await gw?.end();
    await Promise.all(providers.map((p) => p.close()));
    await db?.drop();
    pgServer.stop();
  };
}
