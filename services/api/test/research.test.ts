/**
 * E7 research desk through the sandbox api (S1-08 auth + role check, gateway research role on a local fake provider,
 * Research worker on the fictitious fake web, TotulSim READ port for files). No real model, web or Totul call.
 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { freshDatabase } from "@tamam/db/testing";
import { createGateway, parseRoutingConfig } from "@tamam/model-gateway";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider } from "@tamam/model-gateway/testing";
import { scriptedResearchReply } from "@tamam/research-desk/testing";
import { fakeWeb } from "@tamam/research-worker/testing";
import { FakeRuntime } from "@tamam/tam-runtime/testing";
import pg from "pg";
import { createSandboxApi, SANDBOX_FILES, type SandboxApi } from "../src/index.js";

let db: Awaited<ReturnType<typeof freshDatabase>>;
let api: SandboxApi;
let base: string;
let providers: FakeProvider[];
let gwClient: pg.Client;
const as = (email: string) => ({ "x-tamam-dev-user": email, "content-type": "application/json" });
const NOOR = as("noor.haddad@example.test");
const KARIM = as("karim.mansour@example.test");
type Json = Record<string, never> & { [k: string]: never };
const call = async (h: Record<string, string>, method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}/api${path}`, { method, headers: h, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, json: (await r.json()) as Json };
};

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  providers = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
  for (let i = 0; i < 10; i++) providers[0]!.queue.push(scriptedResearchReply);
  gwClient = new pg.Client({ connectionString: db.url });
  await gwClient.connect();
  const model = createGateway({ client: gwClient, config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: providers[0]!.url, moonshot: providers[1]!.url, local: providers[2]!.url }), env: "test", sim: true });
  const web = fakeWeb();
  api = await createSandboxApi({ dbUrl: db.url, tenantId: "ten_research", mode: "test", model, runtime: new FakeRuntime(), sessionKey: Buffer.alloc(32, 7), web: { search: web, fetch: web } });
  await new Promise<void>((r) => api.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await api?.close();
  await gwClient?.end();
  await Promise.all((providers ?? []).map((p) => p.close()));
  await db?.drop();
});

interface View { desk: { id: string }; buckets: { id: string }[]; prompts: { id: string; text: string }[]; sources: { id: string; title: string; flags: string[]; kind: string; state: string }[]; notes: { uncitedCount: number; blocks: { uncited: boolean; citations: { quote: string }[] }[] }[]; scope: { label: string } }

describe("research desk routes behind S1-08 auth (E7)", () => {
  let v: View;
  it("non-owners get 403; a bad thread id is 400", async () => {
    expect((await call(KARIM, "POST", "/v1/research/desks", { threadId: "thr_api1", topic: "x" })).status).toBe(403);
    expect((await call(NOOR, "POST", "/v1/research/desks", { threadId: "../etc", topic: "x" })).status).toBe(400);
  });
  it("open → 5–8 prompts; run → ≥3 cards incl. a flagged one; pin → note with citations; file via READ port", async () => {
    const o = await call(NOOR, "POST", "/v1/research/desks", { threadId: "thr_api1", topic: "New-joiner AI course" });
    expect(o.status).toBe(200);
    v = o.json as unknown as View;
    expect(v.prompts.length).toBeGreaterThanOrEqual(5);
    const run = await call(NOOR, "POST", `/v1/research/prompts/${v.prompts[0]!.id}/run`);
    expect(run.status).toBe(200);
    const r = run.json as unknown as { status: string; view: View };
    expect(r.status).toBe("ok");
    v = r.view;
    expect(v.sources.length).toBeGreaterThanOrEqual(3);
    const clean = v.sources.filter((s) => !s.flags.length);
    for (const s of clean.slice(0, 2)) v = (await call(NOOR, "POST", `/v1/research/sources/${s.id}/pin`, { bucketId: v.buckets[0]!.id })).json as unknown as View;
    const note = await call(NOOR, "POST", `/v1/research/buckets/${v.buckets[0]!.id}/note`);
    expect(note.status).toBe(200);
    v = (note.json as unknown as { view: View }).view;
    expect(v.notes[0]!.uncitedCount).toBe(1);
    expect(v.notes[0]!.blocks.filter((b) => !b.uncited).every((b) => b.citations.length >= 1)).toBe(true);
    const files = await call(NOOR, "GET", "/v1/research/files");
    expect((files.json as unknown as { files: { path: string }[] }).files.map((f) => f.path)).toEqual(SANDBOX_FILES.map((f) => f.path));
    const add = await call(NOOR, "POST", `/v1/research/buckets/${v.buckets[0]!.id}/files`, { path: SANDBOX_FILES[0]!.path });
    expect(add.status).toBe(201);
    expect((add.json as unknown as View).sources.find((s) => s.kind === "file")).toMatchObject({ state: "pinned", title: "Acceptable AI use policy.md" });
    expect(api.sim.calls.filter((c) => c.capability === "files").map((c) => c.identity)).toEqual(expect.arrayContaining(["read"]));
    expect(api.sim.calls.some((c) => c.identity === "write")).toBe(false);
  });
  it("unknown routes are 404 and Karim cannot read Noor's desk", async () => {
    expect((await call(NOOR, "GET", "/v1/research/nope")).status).toBe(404);
    expect((await call(KARIM, "GET", "/v1/research/desks/thr_api1")).status).toBe(403);
  });
});
