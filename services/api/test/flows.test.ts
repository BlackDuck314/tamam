/**
 * S1-14 through the sandbox api (S1-08 auth, brain service, gateway flow_drafter role on its local fake provider,
 * policy, flow runtime): palette by role, chat → draft, payroll refusal in chat and via the API, edit → new version,
 * dry run, activation over the exact hash with Noor's fixed control + Karim's signed link, registration verified.
 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { freshDatabase } from "@tamam/db/testing";
import { newJoinerFlow } from "@tamam/flow-runtime";
import { scriptedFlowReply } from "@tamam/flow-designer/testing";
import { createGateway, parseRoutingConfig } from "@tamam/model-gateway";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider } from "@tamam/model-gateway/testing";
import { FakeRuntime } from "@tamam/tam-runtime/testing";
import pg from "pg";
import { createSandboxApi, type SandboxApi } from "../src/index.js";

let db: Awaited<ReturnType<typeof freshDatabase>>;
let api: SandboxApi;
let base: string;
let providers: FakeProvider[];
let gwClient: pg.Client;
const as = (email: string) => ({ "x-tamam-dev-user": email, "content-type": "application/json" });
const NOOR = as("noor.haddad@example.test");
const KARIM = as("karim.mansour@example.test");
const LEILA = as("leila.farouk@example.test");
const call = async (h: Record<string, string>, method: string, path: string, body?: unknown) => {
  const r = await fetch(`${base}/api${path}`, { method, headers: h, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, json: (await r.json()) as Record<string, unknown> & { [k: string]: never } };
};
const q = async (sql: string, args: unknown[] = []) => (await db.client.query(sql, args)).rows;

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  providers = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
  for (let i = 0; i < 10; i++) providers[0]!.queue.push(scriptedFlowReply);
  gwClient = new pg.Client({ connectionString: db.url });
  await gwClient.connect();
  const model = createGateway({ client: gwClient, config: parseRoutingConfig(RAW_CONFIG), secrets: vaultFor({ deepseek: providers[0]!.url, moonshot: providers[1]!.url, local: providers[2]!.url }), env: "test", sim: true });
  api = await createSandboxApi({ dbUrl: db.url, tenantId: "ten_flows", mode: "test", model, runtime: new FakeRuntime(), sessionKey: Buffer.alloc(32, 9) });
  await new Promise<void>((r) => api.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await api?.close();
  await gwClient?.end();
  await Promise.all((providers ?? []).map((p) => p.close()));
  await db?.drop();
});

describe("automation designer routes behind S1-08 auth (S1-14)", () => {
  it("palette is filtered by the signed-in person's permission sets; non-owners get 403", async () => {
    const noor = await call(NOOR, "GET", "/v1/flows/palette");
    expect(noor.status).toBe(200);
    const ids = (noor.json["items"] as unknown as { id: string; domain: string }[]).map((i) => i.id);
    expect(ids).toContain("action.mail_template");
    expect(ids.filter((i) => /payroll|bank/.test(i))).toEqual([]);
    const leila = await call(LEILA, "GET", "/v1/flows/palette");
    expect((leila.json["items"] as unknown as { id: string }[]).map((i) => i.id)).toContain("action.bank_form");
    expect((await call(KARIM, "GET", "/v1/flows/palette")).status).toBe(403);
  });

  it("payroll in chat → 422 fixed refusal (R-DOM-001, owner Leila), nothing saved; payroll via the API → refused at save", async () => {
    const r = await call(NOOR, "POST", "/v1/flows/draft", { text: "Also, when someone joins, set up their payroll record and email the bank details form." });
    expect(r.status).toBe(422);
    expect(r.json).toMatchObject({ refused: true, ruleId: "R-DOM-001", domainOwner: { name: "Leila Farouk" }, auditEvent: "policy.refused" });
    const api2 = await call(NOOR, "POST", "/v1/flows", { definition: newJoinerFlow({ domain: "payroll" }) });
    expect(api2.status).toBe(422);
    expect(api2.json).toMatchObject({ refused: true, ruleId: "R-DOM-001" });
    const bad = structuredClone(newJoinerFlow()) as unknown as { blocks: Record<string, unknown>[] };
    bad.blocks[1] = { id: "a1", kind: "action", after: "t1", op: "payroll.create_record" };
    const api3 = await call(NOOR, "POST", "/v1/flows", { definition: bad });
    expect(api3).toMatchObject({ status: 422, json: { error: "invalid_definition" } });
    expect(await q("SELECT 1 FROM flow.flow_versions")).toEqual([]);
  });

  it("chat → draft → edit (day 18 = v2) → dry run → activation (Noor's control + Karim's signed link) → live and verified", async () => {
    const d = await call(NOOR, "POST", "/v1/flows/draft", { text: "I want all new joiners to get an email inviting them to this course in their first week, a reminder if they don't take it by week three, a notification to me when they complete it, and a monthly engagement report." });
    expect(d.status).toBe(201);
    const v1 = d.json["version"] as unknown as { versionId: string; state: string; resolutions: Record<string, string> };
    expect(v1.state).toBe("draft");
    expect(v1.resolutions["ap"]).toMatch(/Karim Mansour/);
    const e = await call(NOOR, "POST", `/v1/flows/versions/${v1.versionId}/edit`, { edit: { op: "set_wait", block: "w1", days: 18 } });
    expect(e.status).toBe(201);
    const v2 = e.json as unknown as { versionId: string; version: number; sha256: string };
    expect(v2.version).toBe(2);
    expect((await call(NOOR, "POST", `/v1/flows/versions/${v1.versionId}/edit`, { edit: { op: "set_template", name: "invite", subject: "x", body: "mail boss@example.test" } })).status).toBe(422);
    const dr = await call(NOOR, "POST", `/v1/flows/versions/${v2.versionId}/dry-run`);
    expect((dr.json["messages"] as unknown as unknown[]).length).toBe(6);
    expect(await q("SELECT 1 FROM ops.actor_ops")).toEqual([]);
    const a = await call(NOOR, "POST", `/v1/flows/versions/${v2.versionId}/activation`);
    expect(a.status).toBe(201);
    expect(a.json).toMatchObject({ state: "pending", contentSha256: v2.sha256, ruleId: "R-FLOW-001", versionState: "pending_activation" });
    const approvalId = a.json["approvalId"] as unknown as string;
    const links = a.json["simLinks"] as unknown as { approverId: string; token: string }[];
    expect(links.map((l) => l.approverId)).toEqual(["per_karim"]);
    expect((await call(KARIM, "POST", `/v1/flows/approvals/${approvalId}/approve`)).status).toBe(403);
    const n = await call(NOOR, "POST", `/v1/flows/approvals/${approvalId}/approve`, {});
    expect(n.json).toMatchObject({ state: "pending", activated: false });
    expect((await call(NOOR, "POST", `/a/${links[0]!.token}`, { decision: "approve" })).status).toBe(403);
    const k = await call(KARIM, "POST", `/a/${links[0]!.token}`, { decision: "approve" });
    expect(k).toMatchObject({ status: 200, json: { state: "sealed", flow: { activated: true, verified: true } } });
    const g = await call(NOOR, "GET", `/v1/flows/approvals/${approvalId}`);
    expect(g.json).toMatchObject({ versionState: "active", registrationVerified: true, approvers: [{ id: "per_noor", status: "approved" }, { id: "per_karim", status: "approved" }] });
    expect(await q("SELECT state FROM flow.flow_versions ORDER BY version")).toEqual([{ state: "draft" }, { state: "active" }]);
  });
});
