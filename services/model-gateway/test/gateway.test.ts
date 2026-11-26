import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { readEvents } from "@tamam/audit";
import { freshDatabase } from "@tamam/db/testing";
import {
  createGateway, createGatewayServer, gatewayClient, GatewayError, parseRoutingConfig, type Gateway, type JsonSchema,
} from "../src/index.js";
import { fakeProvider, RAW_CONFIG, vaultFor, type FakeProvider } from "./fake-provider.js";

const T = "ten_gw";
let db: Awaited<ReturnType<typeof freshDatabase>>;
let ds: FakeProvider, ms: FakeProvider, lo: FakeProvider;
let gw: Gateway;
let vault: ReturnType<typeof vaultFor>;

const schema: { name: string; schema: JsonSchema } = {
  name: "intent", schema: { type: "object", additionalProperties: false, required: ["intent"], properties: { intent: { type: "string", enum: ["approve", "reject"] } } },
};
const msg = [{ role: "user" as const, content: "classify this" }];
const tool = { type: "function" as const, function: { name: "send_mail", parameters: {} } };

async function calls() {
  return (await db.client.query("SELECT * FROM rt.llm_calls WHERE tenant_id = $1 ORDER BY at, id", [T])).rows;
}
async function llmEvents() {
  return (await readEvents(db.client, T)).filter((e) => e.eventType === "llm.call");
}

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  [ds, ms, lo] = await Promise.all([fakeProvider(), fakeProvider(), fakeProvider()]);
  vault = vaultFor({ deepseek: ds.url, moonshot: ms.url, local: lo.url });
  gw = createGateway({ client: db.client, config: parseRoutingConfig(RAW_CONFIG), secrets: vault, env: "test", sim: true });
});
afterAll(async () => {
  await Promise.all([ds.close(), ms.close(), lo.close()]);
  await db.drop();
});
afterEach(async () => {
  await db.client.query("DELETE FROM rt.llm_calls; DELETE FROM rt.caps; DELETE FROM rt.model_halt");
  for (const f of [ds, ms, lo]) { f.seen.length = 0; f.queue.length = 0; }
});

describe("S1-06 metering: one rt.llm_calls row and one llm.call audit event per call", () => {
  it("records tokens, cost, provider, model, region and the correlation", async () => {
    const before = (await llmEvents()).length;
    ms.queue.push("hello");
    const out = await gw.complete({ tenantId: T, role: "tam", messages: msg, correlation: { thr: "thr_abc" } });
    expect(out).toMatchObject({ ok: true, content: "hello", provider: "moonshot", model: "kimi-k2" });
    const rows = await calls();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ role: "tam", provider: "moonshot", model: "kimi-k2", region: "cn", tokens_in: 1000, tokens_out: 500, outcome: "ok", correlation: { thr: "thr_abc" } });
    expect(Number(rows[0].cost_usd_est)).toBeCloseTo((1000 * 0.6 + 500 * 2.5) / 1e6, 9);
    const ev = (await llmEvents()).slice(before);
    expect(ev).toHaveLength(1);
    expect(ev[0]!.payload).toMatchObject({ call_id: rows[0].id, role: "tam", provider: "moonshot", outcome: "ok" });
    expect(ev[0]!.correlation).toMatchObject({ thr: "thr_abc", llm: rows[0].id });
  });
  it("resolves provider URL and key from vault references at call time, sending the key only as bearer", async () => {
    ds.queue.push("{}");
    await gw.complete({ tenantId: T, role: "research", messages: msg });
    expect(ds.seen[0]!.auth).toBe("Bearer test-placeholder-deepseek");
    expect(ds.seen[0]!.path).toBe("/v1/chat/completions");
    expect(vault.resolved).toContain("vault://kv/gateway/deepseek/api_key");
    const rows = await calls();
    expect(JSON.stringify(rows)).not.toContain("test-placeholder");
  });
});

describe("role routing and tool stripping", () => {
  it("routes reader → DeepSeek and tam → Moonshot", async () => {
    ds.queue.push('{"intent":"approve"}');
    ms.queue.push("ok");
    await gw.complete({ tenantId: T, role: "reader", messages: msg, schema });
    await gw.complete({ tenantId: T, role: "tam", messages: msg });
    expect(ds.seen).toHaveLength(1);
    expect(ms.seen).toHaveLength(1);
  });
  it.each(["reader", "research", "composer", "flow_drafter"] as const)("strips tools for worker role %s", async (role) => {
    const target = role === "composer" ? ms : ds;
    target.queue.push('{"intent":"approve"}');
    await gw.complete({ tenantId: T, role, messages: msg, tools: [tool] });
    expect(target.seen[0]!.body).not.toHaveProperty("tools");
    expect((await calls())[0].tools_stripped).toBe(true);
  });
  it("passes tools through for the resident Tam", async () => {
    ms.queue.push("ok");
    await gw.complete({ tenantId: T, role: "tam", messages: msg, tools: [tool] });
    expect(ms.seen[0]!.body["tools"]).toEqual([tool]);
  });
  it("falls back to the role's fallback provider on a provider error, metering both", async () => {
    ds.queue.push({ status: 500 });
    lo.queue.push('{"intent":"reject"}');
    const out = await gw.complete({ tenantId: T, role: "reader", messages: msg, schema });
    expect(out).toMatchObject({ ok: true, provider: "local", json: { intent: "reject" } });
    expect((await calls()).map((r) => [r.provider, r.outcome])).toEqual([["deepseek", "provider_error"], ["local", "ok"]]);
  });
  it("refuses a prompt that contains a secret pattern before any provider call", async () => {
    await expect(gw.complete({ tenantId: T, role: "tam", messages: [{ role: "user", content: "key -----BEGIN PRIVATE KEY----- abc" }] }))
      .rejects.toMatchObject({ code: "secret_in_prompt", status: 400 });
    expect(ms.seen).toHaveLength(0);
  });
});

describe("structured output: validate, one repair retry, then schema_invalid", () => {
  it("repairs once and succeeds", async () => {
    ds.queue.push("not json", '{"intent":"approve"}');
    const out = await gw.complete({ tenantId: T, role: "reader", messages: msg, schema });
    expect(out).toMatchObject({ ok: true, json: { intent: "approve" } });
    expect(ds.seen).toHaveLength(2);
    const repair = (ds.seen[1]!.body["messages"] as { role: string; content: string }[]).at(-1)!;
    expect(repair.content).toMatch(/did not match the required JSON Schema/);
    expect((await calls()).map((r) => [r.outcome, r.schema_ok, r.attempt])).toEqual([["schema_invalid", false, 1], ["ok", true, 2]]);
  });
  it("returns schema_invalid after the retry also fails (caller marks needs_human)", async () => {
    ds.queue.push('{"intent":"send"}', '{"intent":"approve","to":"x@example.test"}');
    const out = await gw.complete({ tenantId: T, role: "reader", messages: msg, schema });
    expect(out).toMatchObject({ ok: false, reason: "schema_invalid" });
    expect(ds.seen).toHaveLength(2);
    expect((await calls()).map((r) => r.outcome)).toEqual(["schema_invalid", "schema_invalid"]);
  });
});

describe("caps return 429", () => {
  it("tenant daily cap: the call after the budget is spent is refused with 429 and metered as capped", async () => {
    await gw.setCap(T, "tenant", 0.001);
    ms.queue.push("first");
    await gw.complete({ tenantId: T, role: "tam", messages: msg });
    const err = await gw.complete({ tenantId: T, role: "tam", messages: msg }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GatewayError);
    expect(err).toMatchObject({ code: "cap_exceeded", status: 429 });
    expect(ms.seen).toHaveLength(1);
    expect((await calls()).map((r) => r.outcome)).toEqual(["ok", "capped"]);
  });
  it("session cap applies per session only", async () => {
    await gw.setCap(T, "session", 0.0005);
    ms.queue.push("a", "b");
    await gw.complete({ tenantId: T, role: "tam", messages: msg, sessionId: "ses_one" });
    await expect(gw.complete({ tenantId: T, role: "tam", messages: msg, sessionId: "ses_one" })).rejects.toMatchObject({ status: 429 });
    await expect(gw.complete({ tenantId: T, role: "tam", messages: msg, sessionId: "ses_two" })).resolves.toMatchObject({ ok: true });
  });
});

describe("model.halt blocks within one call", () => {
  it("a halt engaged for all providers blocks the next call (503) without contacting a provider", async () => {
    await gw.setHalt(T, "*", true, "human:usr_it_admin", "full stop");
    await expect(gw.complete({ tenantId: T, role: "tam", messages: msg })).rejects.toMatchObject({ code: "halted", status: 503 });
    expect(ms.seen).toHaveLength(0);
    expect((await calls()).map((r) => r.outcome)).toEqual(["halted"]);
    expect((await readEvents(db.client, T)).some((e) => e.eventType === "model.halted")).toBe(true);
    await gw.setHalt(T, "*", false, "human:usr_it_admin");
    ms.queue.push("back");
    await expect(gw.complete({ tenantId: T, role: "tam", messages: msg })).resolves.toMatchObject({ ok: true });
  });
  it("a halt engaged while a call is in flight stops its repair retry (no second provider request)", async () => {
    ds.queue.push(async () => {
      await gw.setHalt("*", "*", true, "human:usr_it_admin", "engaged mid-call");
      return "not json";
    });
    await expect(gw.complete({ tenantId: T, role: "reader", messages: msg, schema })).rejects.toMatchObject({ code: "halted" });
    expect(ds.seen).toHaveLength(1);
    await gw.setHalt("*", "*", false, "human:usr_it_admin");
  });
  it("a per-provider halt blocks only that provider", async () => {
    await gw.setHalt(T, "moonshot", true, "human:usr_it_admin");
    await expect(gw.complete({ tenantId: T, role: "tam", messages: msg })).rejects.toMatchObject({ status: 503 });
    ds.queue.push("{}");
    await expect(gw.complete({ tenantId: T, role: "research", messages: msg })).resolves.toMatchObject({ ok: true });
  });
});

describe("HTTP facade", () => {
  const token = "test-reader-service-token";
  const grants = [{ service: "svc:reader", tokenSha256: createHash("sha256").update(token).digest("hex"), roles: ["reader" as const] }];
  it("maps a cap to HTTP 429 and enforces per-caller roles", async () => {
    const server = createGatewayServer(gw, grants);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const client = gatewayClient({ baseUrl: base, serviceToken: token });
      ds.queue.push('{"intent":"approve"}');
      await expect(client.complete({ tenantId: T, role: "reader", messages: msg, schema })).resolves.toMatchObject({ ok: true, json: { intent: "approve" } });
      await expect(client.complete({ tenantId: T, role: "tam", messages: msg })).rejects.toMatchObject({ code: "unauthorised" });
      await expect(gatewayClient({ baseUrl: base, serviceToken: "wrong" }).complete({ tenantId: T, role: "reader", messages: msg })).rejects.toMatchObject({ code: "unauthorised" });
      await gw.setCap(T, "tenant", 0);
      const res = await fetch(`${base}/v1/complete`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ tenantId: T, role: "reader", messages: msg }) });
      expect(res.status).toBe(429);
      const oai = await fetch(`${base}/v1/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${token}`, "x-tamam-tenant": T }, body: JSON.stringify({ model: "reader", messages: msg }) });
      expect(oai.status).toBe(429);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});
