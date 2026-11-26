/** S1-07 brain service on the sandbox fixture v1 (fictitious data) + TotulSim. */
import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import pg from "pg";
import { readEvents } from "@tamam/audit";
import { loadFixture, readFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { createTotulSim, seedFromFixture } from "@tamam/totul-sim";
import { createBrain, createBrainServer, createMcpHandler, syncDirectory, TOOLS, type Brain, type Principal } from "../src/index.js";

const T = "ten_brain";
const fx = readFixture();
const TODAY = fx.anchor_date; // 2026-11-30
let db: Awaited<ReturnType<typeof freshDatabase>>;
let brain: Brain;
const noor: Principal = { tenantId: T, kind: "user", id: "usr_noor", personId: "per_noor" };

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  await loadFixture(db.client, T);
  brain = createBrain({ client: db.client, env: "test", sim: true, now: () => new Date(`${TODAY}T09:00:00Z`) });
});
afterAll(async () => db.drop());

describe("resolve on the fixture (FR-BR-2)", () => {
  it("'my boss' for Noor → Karim Mansour, with provenance", async () => {
    const r = await brain.resolve(T, "my boss", { currentUser: "per_noor" });
    expect(r).toMatchObject({ status: "resolved", via: "alias", kind: "person", entities: [{ id: "per_karim", displayName: "Karim Mansour" }], confidence: 1 });
    expect(r.provenance[0]).toMatchObject({ source: "totul:directory", status: "confirmed" });
  });
  it("'My  Boss' is normalised; without a current user it is not found", async () => {
    expect((await brain.resolve(T, " My  Boss ", { currentUser: "per_yusuf" })).entities.map((e) => e.id)).toEqual(["per_rania"]);
    expect(await brain.resolve(T, "my boss")).toMatchObject({ status: "not_found", reason: "no current user" });
  });
  it("'new joiners' → the three fixture joiners within 30 days", async () => {
    const r = await brain.resolve(T, "new joiners", { today: TODAY });
    expect(r.status).toBe("resolved");
    expect(r.entities.map((e) => e.id).sort()).toEqual(["per_hadi", "per_mira", "per_yusuf"]);
    expect(r.provenance).toHaveLength(3);
  });
  it("'this course' → the thread's course, or the one course the user owns", async () => {
    expect(await brain.resolve(T, "this course", { currentUser: "per_noor", courseId: "crs_secure_agents" }))
      .toMatchObject({ status: "resolved", kind: "course", entities: [{ id: "crs_secure_agents", displayName: "AI skills and secure agent design" }], confidence: 1 });
    expect(await brain.resolve(T, "this course", { currentUser: "per_noor" })).toMatchObject({ status: "resolved", entities: [{ id: "crs_secure_agents" }], confidence: 0.8 });
    expect(await brain.resolve(T, "this course", { currentUser: "per_karim" })).toMatchObject({ status: "not_found" });
    expect(await brain.resolve(T, "this course", { courseId: "per_karim" })).toMatchObject({ status: "not_found" });
  });
  it("'payroll' → the payroll owner; names resolve by trigram; nonsense is not found", async () => {
    expect((await brain.resolve(T, "payroll")).entities.map((e) => e.id)).toEqual(["per_leila"]);
    expect(await brain.resolve(T, "Karim")).toMatchObject({ status: "resolved", via: "trigram", entities: [{ id: "per_karim" }] });
    expect(await brain.resolve(T, "zzqx unknown")).toMatchObject({ status: "not_found" });
  });
  it("is tenant-isolated", async () => {
    expect(await brain.resolve("ten_other", "my boss", { currentUser: "per_noor" })).toMatchObject({ status: "not_found" });
  });
});

describe("joiners, permissions, RecipientDirectory", () => {
  it("joiners lists start date and confirmed email", async () => {
    const j = await brain.joiners(T, { anchor: TODAY });
    expect(j.map((x) => [x.id, x.startDate, x.email])).toEqual([
      ["per_yusuf", "2026-12-07", "yusuf.rahman@example.test"], ["per_mira", "2026-12-14", "mira.sabri@example.test"], ["per_hadi", "2026-12-21", "hadi.mourad@example.test"],
    ]);
  });
  it("permissions of a role are versioned", async () => {
    const [ps] = await brain.permissions(T, "rol_training_lead");
    expect(ps).toMatchObject({ id: "ps_training_lead", version: 1, domains: ["training"] });
    expect(ps!.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("recipients(ids) returns confirmed addresses only and fails on an unknown id", async () => {
    expect(await brain.recipients(T, ["per_karim", "per_yusuf"])).toEqual([
      { id: "per_karim", kind: "person", displayName: "Karim Mansour", email: "karim.mansour@example.test" },
      { id: "per_yusuf", kind: "person", displayName: "Yusuf Rahman", email: "yusuf.rahman@example.test" },
    ]);
    await expect(brain.recipients(T, ["per_karim", "grp_people"])).rejects.toMatchObject({ code: "not_found" });
  });
  it("a PROPOSED email fact is never used as a recipient address", async () => {
    await brain.proposeFact(T, { subjectId: "per_mira", predicate: "email", objectValue: "attacker@evil.invalid", source: "model:tam", confidence: 0.9 }, "svc:tam-runtime");
    expect((await brain.recipients(T, ["per_mira"]))[0]!.email).toBe("mira.sabri@example.test");
  });
  it("searchRecipients finds people by name for the picker", async () => {
    expect((await brain.searchRecipients(T, "yusuf")).map((r) => r.id)).toEqual(["per_yusuf"]);
  });
});

describe("facts: propose is always proposed; confirm/reject is human-only", () => {
  it("proposes, audits, and a person confirms", async () => {
    const f = await brain.proposeFact(T, { subjectId: "per_yusuf", predicate: "prefers_name", objectValue: "Yus", source: "thread:thr_abc1", confidence: 0.7 }, "svc:tam-runtime");
    expect(f.status).toBe("proposed");
    await expect(brain.decideFact(T, f.id, "confirm", "svc:tam-runtime")).rejects.toMatchObject({ code: "forbidden" });
    const c = await brain.decideFact(T, f.id, "confirm", "per_noor");
    expect(c).toMatchObject({ status: "confirmed", confirmedBy: "per_noor" });
    await expect(brain.decideFact(T, f.id, "reject", "per_noor")).rejects.toMatchObject({ code: "not_found" });
    const types = (await readEvents(db.client, T)).map((e) => e.eventType);
    expect(types).toEqual(expect.arrayContaining(["brain.fact_proposed", "brain.fact_confirmed"]));
  });
  it("rejects free-text provenance", async () => {
    await expect(brain.proposeFact(T, { subjectId: "per_yusuf", predicate: "x", objectValue: 1, source: "the email said so", confidence: 1 }, "svc:x")).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("T-MCP-03: the MCP tool surface has no action verbs; the only write is propose-fact", () => {
  const ACTION_VERBS = /(^|[._])(send|mail|email|forward|reply|create|update|delete|remove|write|set|put|post|patch|approve|confirm|reject|seal|publish|deploy|invite|enrol|enroll|schedule|book|execute|exec|run|act|activate|start|trigger|notify|grant|revoke|pay|transfer|upload|share)([._]|$)/i;
  let sid: string;
  let h: ReturnType<typeof createMcpHandler>;
  beforeAll(() => { h = createMcpHandler(brain); });
  const call = async (method: string, params?: Record<string, unknown>) =>
    (await h.handle(noor, { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }, sid)).response as { result?: Record<string, unknown>; error?: { code: number } };

  it("initialize → session; calls without the session are refused", async () => {
    const r = await h.handle(noor, { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } } });
    expect(r.response).toMatchObject({ result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "tamam-brain" } } });
    sid = r.sessionId!;
    expect((await h.handle(noor, { jsonrpc: "2.0", id: 2, method: "tools/list" })).response).toMatchObject({ error: { code: -32001 } });
    const other: Principal = { ...noor, id: "usr_other", personId: "per_karim" };
    expect((await h.handle(other, { jsonrpc: "2.0", id: 2, method: "tools/list" }, sid)).response).toMatchObject({ error: { code: -32001 } });
    expect((await h.handle(noor, { jsonrpc: "2.0", method: "notifications/initialized" }, sid)).status).toBe(202);
  });
  it("lists exactly the read tools plus brain.propose_fact, with no action verb in any name", async () => {
    const tools = (await call("tools/list")).result!["tools"] as { name: string; annotations: { readOnlyHint: boolean } }[];
    expect(tools.map((t) => t.name)).toEqual([
      "brain.resolve", "brain.get_entity", "brain.search", "brain.facts", "brain.joiners", "brain.permissions_for_me", "brain.propose_fact",
    ]);
    for (const t of tools) expect(t.name.replace(/^brain\./, "")).not.toMatch(ACTION_VERBS);
    expect(tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name)).toEqual(["brain.propose_fact"]);
    expect(TOOLS).toHaveLength(tools.length);
  });
  it("the verb check is not vacuous", () => {
    for (const bad of ["mail.send", "send_mail", "calendar.create_event", "approve", "flow.activate", "site_publish"]) expect(bad).toMatch(ACTION_VERBS);
  });
  it("brain.resolve uses the caller's identity for 'my boss'", async () => {
    const r = await call("tools/call", { name: "brain.resolve", arguments: { phrase: "my boss" } });
    expect(r.result).toMatchObject({ isError: false, structuredContent: { entities: [{ id: "per_karim" }] } });
  });
  it("brain.propose_fact always yields a proposed fact with server-set provenance", async () => {
    const r = await call("tools/call", { name: "brain.propose_fact", arguments: { subject_id: "per_mira", predicate: "prefers_name", object_value: "Mi", confidence: 0.6, thread_id: "thr_x1" } });
    expect(r.result).toMatchObject({ isError: false, structuredContent: { status: "proposed", source: "thread:thr_x1" } });
    const smuggle = await call("tools/call", { name: "brain.propose_fact", arguments: { subject_id: "per_mira", predicate: "p", object_value: 1, confidence: 1, status: "confirmed", source: "totul:directory" } });
    expect(smuggle.result).toMatchObject({ isError: true });
  });
  it("unknown tools and methods are errors", async () => {
    expect(await call("tools/call", { name: "mail.send", arguments: {} })).toMatchObject({ error: { code: -32602 } });
    expect(await call("resources/write")).toMatchObject({ error: { code: -32601 } });
  });
});

describe("directory sync from the Totul READ port (TotulSim)", () => {
  // #37: brain keys are (tenant_id, id), so the synced tenant shares the database with tenant T, which already
  // holds the same fixture ids (per_noor, per_karim, ...). Own connection, same database.
  const S = "ten_sync";
  let sb: Brain;
  let sdb: { client: pg.Client; url: string };
  const sim = createTotulSim({
    seed: seedFromFixture(fx), session: S, sitesDir: mkdtempSync(join(tmpdir(), "tamam-brain-sites-")), webhookKey: Buffer.from("sim-only-test-key-not-a-secret"),
  });
  beforeAll(async () => {
    sdb = { client: new pg.Client({ connectionString: db.url }), url: db.url };
    await sdb.client.connect();
    sb = createBrain({ client: sdb.client, env: "test", sim: true, now: () => new Date(`${TODAY}T09:00:00Z`) });
    // Phrase aliases are tenant configuration (seeded at onboarding), not directory data.
    await sb.tx(S, async () => {
      for (const a of fx.aliases) await sdb.client.query("INSERT INTO brain.aliases (tenant_id, phrase, entity_kind, resolver) VALUES ($1,$2,$3,$4)", [S, a.phrase, a.entity_kind, a.resolver]);
    });
  });
  afterAll(async () => sdb.client.end());

  it("the first sync creates people and confirmed facts and emits person.joined for the 3 joiners", async () => {
    const listener = new pg.Client({ connectionString: sdb.url });
    await listener.connect();
    const notes: string[] = [];
    listener.on("notification", (n) => notes.push(n.payload ?? ""));
    await listener.query("LISTEN tamam_events");
    try {
      const s = await syncDirectory(sb, S, sim.read.directory, { today: TODAY });
      expect(s).toMatchObject({ added: 40, removed: 0, factsSuperseded: 0 });
      expect(s.joined.sort()).toEqual(["per_hadi", "per_mira", "per_yusuf"]);
      expect((await sb.resolve(S, "my boss", { currentUser: "per_noor" })).entities.map((e) => e.id)).toEqual(["per_karim"]);
      const facts = await sb.facts(S, { subject: "per_yusuf" });
      expect(facts.every((f) => f.status === "confirmed" && f.source === "totul:directory" && f.confirmedBy === "system:directory-sync")).toBe(true);
      const joined = (await readEvents(sdb.client, S)).filter((e) => e.eventType === "person.joined");
      expect(joined.map((e) => e.payload)).toEqual(expect.arrayContaining([{ person_id: "per_yusuf", start_date: "2026-12-07", source: "totul:directory" }]));
      expect(joined[0]!.actorIdentity).toBe("system:directory-sync");
      await new Promise((r) => setTimeout(r, 100));
      expect(notes.map((n) => JSON.parse(n).person_id).sort()).toEqual(["per_hadi", "per_mira", "per_yusuf"]);
    } finally {
      await listener.end();
    }
  });
  it("a new joiner added in Totul appears on the next sync, once", async () => {
    sim.control.addJoiner({ id: "per_noah", displayName: "Noah Saad", email: "noah.saad@example.test", title: "Analyst", startDate: "2026-12-10", managerId: "per_huda", groups: ["grp_ops"] });
    const s = await syncDirectory(sb, S, sim.read.directory, { today: TODAY });
    expect(s).toMatchObject({ added: 1, joined: ["per_noah"] });
    expect((await sb.resolve(S, "new joiners", { today: TODAY })).entities.map((e) => e.id)).toContain("per_noah");
    expect((await sb.recipients(S, ["per_noah"]))[0]!.email).toBe("noah.saad@example.test");
    expect(await syncDirectory(sb, S, sim.read.directory, { today: TODAY })).toMatchObject({ added: 0, joined: [] });
    expect((await readEvents(sdb.client, S)).filter((e) => e.eventType === "person.joined")).toHaveLength(4);
  });
  it("a changed manager supersedes the old fact instead of overwriting it", async () => {
    sim.control.addJoiner({ id: "per_noah", displayName: "Noah Saad", email: "noah.saad@example.test", title: "Analyst", startDate: "2026-12-10", managerId: "per_noor", groups: ["grp_ops"] });
    const s = await syncDirectory(sb, S, sim.read.directory, { today: TODAY });
    expect(s).toMatchObject({ factsSuperseded: 1, factsInserted: 1, joined: [] });
    expect((await sb.resolve(S, "my boss", { currentUser: "per_noah" })).entities.map((e) => e.id)).toEqual(["per_noor"]);
    const all = await sb.facts(S, { subject: "per_huda", status: "superseded" });
    expect(all.map((f) => [f.predicate, f.objectId])).toEqual([["manager_of", "per_noah"]]);
  });
  it("the sync reads through the READ identity only", () => {
    expect(new Set(sim.calls.filter((c) => c.capability === "directory").map((c) => c.identity))).toEqual(new Set(["read", "sim-control"]));
  });
});

describe("REST + MCP over HTTP", () => {
  it("serves /brain/v1 and /mcp with the principal from authentication", async () => {
    const tokens: Record<string, Principal> = { "Bearer test-session-noor": noor, "Bearer test-svc-ingest": { tenantId: T, kind: "service", id: "svc:ingest" } };
    const server = createBrainServer(brain, (req) => Promise.resolve(tokens[req.headers.authorization ?? ""] ?? null));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const get = (p: string, auth = "Bearer test-session-noor") => fetch(`${base}${p}`, { headers: { authorization: auth } });
    const post = (p: string, body: unknown, auth = "Bearer test-session-noor", extra: Record<string, string> = {}) =>
      fetch(`${base}${p}`, { method: "POST", headers: { authorization: auth, "content-type": "application/json", ...extra }, body: JSON.stringify(body) });
    try {
      expect((await get("/brain/v1/entities/per_noor", "Bearer nope")).status).toBe(401);
      expect(await (await post("/brain/v1/resolve", { phrase: "my boss" })).json()).toMatchObject({ entities: [{ id: "per_karim" }] });
      expect(await (await post("/brain/v1/resolve", { phrase: "this course", context: { course_id: "crs_secure_agents" } })).json()).toMatchObject({ entities: [{ id: "crs_secure_agents" }] });
      expect((await (await get(`/brain/v1/joiners?window=30d&anchor=${TODAY}`)).json() as unknown[]).length).toBe(3);
      expect(await (await get("/brain/v1/recipients?ids=per_karim")).json()).toEqual([{ id: "per_karim", kind: "person", displayName: "Karim Mansour", email: "karim.mansour@example.test" }]);
      expect((await get("/brain/v1/recipients?ids=per_nobody")).status).toBe(404);
      expect((await get("/brain/v1/entities/per_noor")).status).toBe(200);
      expect((await get("/brain/v1/permissions/rol_training_lead?version=1")).status).toBe(200);
      const f = (await (await post("/brain/v1/facts", { subject_id: "per_hadi", predicate: "prefers_name", object_value: "H", confidence: 0.5, source: "model:tam" }, "Bearer test-svc-ingest")).json()) as { id: string; status: string };
      expect(f.status).toBe("proposed");
      expect((await post(`/brain/v1/facts/${f.id}/confirm`, {}, "Bearer test-svc-ingest")).status).toBe(403);
      expect(await (await post(`/brain/v1/facts/${f.id}/confirm`, {})).json()).toMatchObject({ status: "confirmed", confirmedBy: "per_noor" });
      const init = await post("/mcp", { jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
      const sid = init.headers.get("mcp-session-id")!;
      expect(sid).toMatch(/^[0-9a-f]{32}$/);
      const list = (await (await post("/mcp", { jsonrpc: "2.0", id: 2, method: "tools/list" }, undefined, { "mcp-session-id": sid })).json()) as { result: { tools: unknown[] } };
      expect(list.result.tools).toHaveLength(7);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});
