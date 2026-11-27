/**
 * E8 presentation editor through the sandbox api: S1-08 auth + role check; research desk → deck → PDF export → composer
 * attaches the export → the approval seals the PDF's sha256 inside the mail content hash → Actor re-hashes the stored
 * bytes → TotulSim delivers the attachment → Verifier reads it back. Gateway on a local fake provider, fictitious web.
 */
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { readEvents } from "@tamam/audit";
import { freshDatabase } from "@tamam/db/testing";
import { isDeckRequest, scriptedDeckReply } from "@tamam/deck/testing";
import { createGateway, parseRoutingConfig } from "@tamam/model-gateway";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider } from "@tamam/model-gateway/testing";
import { scriptedResearchReply } from "@tamam/research-desk/testing";
import { fakeWeb } from "@tamam/research-worker/testing";
import { FakeRuntime } from "@tamam/tam-runtime/testing";
import { mailContentHash } from "@tamam/totul-port";
import pg from "pg";
import { createSandboxApi, type SandboxApi } from "../src/index.js";

const T = "ten_deckapi";
const THR = "thr_deckapi1";
let db: Awaited<ReturnType<typeof freshDatabase>>;
let api: SandboxApi;
let base: string;
let providers: FakeProvider[];
let gwClient: pg.Client;
const as = (email: string) => ({ "x-tamam-dev-user": email, "content-type": "application/json" });
const NOOR = as("noor.haddad@example.test");
const KARIM = as("karim.mansour@example.test");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const call = async (h: Record<string, string>, method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}/api${path}`, { method, headers: h, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, json: (await r.json().catch(() => null)) as Json };
};
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  providers = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
  for (let i = 0; i < 100; i++) providers[0]!.queue.push((seen) => (isDeckRequest(seen) ? scriptedDeckReply(seen) : scriptedResearchReply(seen)));
  gwClient = new pg.Client({ connectionString: db.url });
  await gwClient.connect();
  const model = createGateway({ client: gwClient, config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: providers[0]!.url, moonshot: providers[1]!.url, local: providers[2]!.url }), env: "test", sim: true });
  const web = fakeWeb();
  api = await createSandboxApi({ dbUrl: db.url, tenantId: T, mode: "test", model, runtime: new FakeRuntime(), sessionKey: Buffer.alloc(32, 9), web: { search: web, fetch: web } });
  await new Promise<void>((r) => api.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await api?.close();
  await gwClient?.end();
  await Promise.all((providers ?? []).map((p) => p.close()));
  await db?.drop();
});

let deskView: Json;
let exportA: Json;

describe("E8 deck through the api", () => {
  it("only the loop owner reaches /v1/deck; a deck needs a desk with cited findings", async () => {
    expect((await call(KARIM, "GET", `/v1/deck/decks/${THR}`)).status).toBe(403);
    expect((await call(NOOR, "GET", `/v1/deck/decks/${THR}`)).status).toBe(404);
    deskView = (await call(NOOR, "POST", "/v1/research/desks", { threadId: THR, topic: "New-joiner AI course" })).json;
    deskView = (await call(NOOR, "POST", `/v1/research/desks/${THR}/prompts`, { text: "What do secure-agent design guides recommend about tool permissions for HR and training tools?" })).json;
    deskView = (await call(NOOR, "POST", `/v1/research/prompts/${deskView.prompts.at(-1).id}/run`)).json.view;
    for (const s of deskView.sources.filter((x: Json) => !x.flags.length).slice(0, 3)) deskView = (await call(NOOR, "POST", `/v1/research/sources/${s.id}/pin`, { bucketId: deskView.buckets[0].id })).json;
    expect(deskView.slidesAffected).toBeNull();
    expect((await call(NOOR, "POST", `/v1/deck/decks/${THR}/outline`)).status).toBe(409);
    deskView = (await call(NOOR, "POST", `/v1/research/buckets/${deskView.buckets[0].id}/note`)).json.view;
  });
  it("outline → slides → export PDF (sha256 recorded; the file route serves the same bytes)", async () => {
    const o = await call(NOOR, "POST", `/v1/deck/decks/${THR}/outline`);
    expect(o.json.status).toBe("ok");
    const s = await call(NOOR, "POST", `/v1/deck/decks/${THR}/slides`);
    expect(s.json.view.slides.length).toBeGreaterThanOrEqual(6);
    const e = await call(NOOR, "POST", `/v1/deck/decks/${THR}/export`);
    expect(e.status).toBe(201);
    exportA = e.json.export;
    const f = await fetch(`${base}/api/v1/deck/exports/${exportA.id}/file`, { headers: NOOR });
    expect(f.headers.get("content-type")).toBe("application/pdf");
    const bytes = new Uint8Array(await f.arrayBuffer());
    expect(sha(bytes)).toBe(exportA.sha256);
    expect((await fetch(`${base}/api/v1/deck/exports/${exportA.id}/file`, { headers: KARIM })).status).toBe(403);
  });
  it("attach → the approval seals the PDF sha256 inside the content hash → send → the attachment arrives and is verified", async () => {
    const subject = "New-joiner AI course: deck for your review";
    const body = "Hi Karim,\n\nThe deck is attached.\n\nNoor";
    const prep = await call(NOOR, "POST", "/composer/mail", { to: ["per_karim"], subject, body, attachment: { exportId: exportA.id } });
    expect(prep.status).toBe(201);
    const att = { name: exportA.name, mime: "application/pdf", sha256: exportA.sha256 };
    expect(prep.json.attachment).toMatchObject(att);
    expect(prep.json.facts[0]).toMatchObject({ label: "Attachment", value: expect.stringContaining(`sha256:${exportA.sha256}`) });
    expect(prep.json.contentSha256).toBe(mailContentHash({ from: "noor.haddad@example.test", to: ["karim.mansour@example.test"], cc: [], subject, body, attachments: [att] }));
    expect(prep.json.contentSha256).not.toBe(mailContentHash({ from: "noor.haddad@example.test", to: ["karim.mansour@example.test"], cc: [], subject, body }));
    const done = await call(NOOR, "POST", `/composer/approvals/${prep.json.id}/approve`, { threadId: THR });
    expect(done.json).toMatchObject({ status: "done", verify: "ok" });
    const sent = (await api.sim.read.mail.listSentBy("noor.haddad@example.test", new Date(0)));
    const item = await api.sim.read.mail.getSentItem({ kind: "mail", id: sent.at(-1)!.id });
    expect(item!.attachments).toEqual([{ ...att, size: exportA.size }]);
    const ev = (await readEvents(db.client, T)).filter((x) => x.correlation["apv"] === prep.json.id).map((x) => x.eventType);
    expect(ev).toEqual(["approval.requested", "approval.approved", "approval.sealed", "approval.envelope_issued", "actor.op.accepted", "actor.op.executing", "actor.op.done", "verify.ok"]);
  });
  it("an edit after export invalidates the attachment: a new review is refused, and a review made before the edit cannot be sent", async () => {
    const pending = await call(NOOR, "POST", "/composer/mail", { to: ["per_karim"], subject: "Deck again", body: "Same deck.", attachment: { exportId: exportA.id } });
    expect(pending.status).toBe(201);
    const v = (await call(NOOR, "GET", `/v1/deck/decks/${THR}`)).json;
    const edited = (await call(NOOR, "POST", `/v1/deck/slides/${v.slides[1].id}`, { notes: "Edited after export." })).json;
    expect(edited.exports.find((x: Json) => x.id === exportA.id).current).toBe(false);
    expect((await call(NOOR, "POST", "/composer/mail", { to: ["per_karim"], subject: "Deck again", body: "Same deck.", attachment: { exportId: exportA.id } })).status).toBe(409);
    const sentBefore = (await api.sim.read.mail.listSentBy("noor.haddad@example.test", new Date(0))).length;
    const r = await call(NOOR, "POST", `/composer/approvals/${pending.json.id}/approve`, {});
    expect(r.status).toBe(409);
    expect((await api.sim.read.mail.listSentBy("noor.haddad@example.test", new Date(0))).length).toBe(sentBefore);
    // A fresh export is attachable again.
    const e2 = (await call(NOOR, "POST", `/v1/deck/decks/${THR}/export`)).json.export;
    expect(e2.sha256).not.toBe(exportA.sha256);
    expect((await call(NOOR, "POST", "/composer/mail", { to: ["per_karim"], subject: "Deck v2", body: "New deck.", attachment: { exportId: e2.id } })).status).toBe(201);
  });
  it("the research desk shows the real 'N slides affected' after a desk source changes", async () => {
    const v = (await call(NOOR, "GET", `/v1/deck/decks/${THR}`)).json;
    const content = v.slides.filter((s: Json) => s.kind === "content");
    const src = content[0].citations[0].sourceId;
    const n = content.filter((s: Json) => s.citations.some((c: Json) => c.sourceId === src)).length;
    const d = (await call(NOOR, "POST", `/v1/research/sources/${src}/unpin`, { bucketId: deskView.buckets[0].id })).json;
    expect(d.slidesAffected).toBe(n);
    expect((await call(NOOR, "GET", `/v1/deck/decks/${THR}`)).json.staleCount).toBe(n);
  });
});
