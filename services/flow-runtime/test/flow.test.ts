// S1-13: flow model, immutable versions, standing approval per exact version, durable timers, flow gate → Actor,
// completion → notify owner, rate limit, payroll refused at save / activate / run, audit in the same transaction.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readEvents, verifyChain } from "@tamam/audit";
import { signEnvelope } from "@tamam/canonical/seal";
import { redeem } from "@tamam/completion";
import { signoff } from "@tamam/core-approval";
import { verifyOp } from "@tamam/core-verifier";
import { mailContentHash } from "@tamam/totul-port";
import { FlowRefused, FlowValidationError, definitionHash, newJoinerFlow, validateDefinition } from "../src/index.js";
import { DAY, NOOR, addr, completionKey, fixture, flowGateKey, sentTo, world, type World } from "./world.js";

const person = (id: string) => {
  const p = fixture.people.find((x) => x.id === id)!;
  return { id: p.id, displayName: p.name, email: p.email, title: p.title, startDate: p.start_date, groups: p.groups };
};
const tokenIn = (body: string) => /\?t=([A-Za-z0-9_.-]+)/.exec(body)?.[1];
const events = async (w: World, type: string) => (await readEvents(w.db.client, w.tenant)).filter((e) => e.eventType === type);

describe("flow schema: closed catalogue (FR-AU-1, INV-2)", () => {
  it("accepts the canonical new-joiner flow", () => {
    expect(validateDefinition(newJoinerFlow()).blocks).toHaveLength(8);
  });
  it.each([
    ["an unknown trigger", (d: Record<string, unknown>) => { (d["blocks"] as Record<string, unknown>[])[0]!["on"] = "file.uploaded"; }, /not in the catalogue/],
    ["an unknown action", (d: Record<string, unknown>) => { (d["blocks"] as Record<string, unknown>[])[1]!["op"] = "shell.exec"; }, /not in the catalogue/],
    ["a free-typed recipient", (d: Record<string, unknown>) => { (d["blocks"] as Record<string, unknown>[])[1]!["to"] = "someone@elsewhere.test"; }, /trigger\.person \(INV-2\)/],
    ["an unknown key", (d: Record<string, unknown>) => { d["webhook_url"] = "https://x.example.test/"; }, /unknown key 'webhook_url'/],
    ["a template linking off the course site", (d: Record<string, unknown>) => { (d["templates"] as Record<string, Record<string, unknown>>)["invite"]!["urlPrefix"] = "https://evil.example.test/"; }, /urlPrefix must be the course site/],
    ["no standing approval", (d: Record<string, unknown>) => { d["blocks"] = (d["blocks"] as Record<string, unknown>[]).filter((b) => b["kind"] !== "approval"); }, /standing approval/],
    ["an orphan chain", (d: Record<string, unknown>) => { (d["blocks"] as Record<string, unknown>[])[2]!["after"] = "zz"; }, /'after' must name another block/],
  ])("rejects %s", (_n, mutate, msg) => {
    const d = structuredClone(newJoinerFlow()) as unknown as Record<string, unknown>;
    mutate(d);
    expect(() => validateDefinition(d)).toThrow(FlowValidationError);
    expect(() => validateDefinition(d)).toThrow(msg);
  });
});

describe("S1-13 end to end on one tenant (sim clock)", () => {
  const T = "ten_flow1";
  let w: World;
  let flow: { flowId: string; versionId: string; approvalId: string };
  beforeAll(async () => { w = await world(T); });
  afterAll(async () => w?.close());

  it("payroll is refused at save with R-DOM-001 and the owner named; nothing is stored", async () => {
    const err = await w.rt.saveVersion({ tenantId: T, ownerId: "per_noor", definition: newJoinerFlow({ domain: "payroll", name: "Payroll reminders" }) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FlowRefused);
    expect(err).toMatchObject({ ruleId: "R-DOM-001", domainOwner: "per_leila" });
    expect(await w.q("SELECT 1 FROM flow.flow_versions")).toEqual([]);
    expect((await events(w, "flow.save_refused")).at(-1)?.payload).toMatchObject({ rule_id: "R-DOM-001", domain: "payroll" });
  });

  it("activation seals a STANDING approval over the exact version hash (owner + manager), then verifies registration", async () => {
    flow = await w.activeFlow();
    const [a] = await w.q<{ kind: string; op: string; content_sha256: Buffer; required_approvers: string[]; flow_version_id: string; state: string }>(
      "SELECT kind, op, content_sha256, required_approvers, flow_version_id, state FROM ops.approvals WHERE id = $1", [flow.approvalId]);
    const [v] = await w.q<{ sha256: Buffer; state: string; standing_approval_id: string }>("SELECT sha256, state, standing_approval_id FROM flow.flow_versions WHERE id = $1", [flow.versionId]);
    expect(a).toMatchObject({ kind: "standing", op: "flow.activate", state: "sealed", flow_version_id: flow.versionId, required_approvers: ["per_noor", "per_karim"] });
    expect(a!.content_sha256.equals(v!.sha256)).toBe(true);
    expect(v).toMatchObject({ state: "active", standing_approval_id: flow.approvalId });
    expect((await w.q("SELECT trigger FROM flow.trigger_subscriptions ORDER BY trigger")).map((r) => r["trigger"])).toEqual(["course.completed", "person.joined"]);
    expect((await events(w, "flow.registration_verified"))).toHaveLength(1);
  });

  it("dry run renders every message for the joiners and makes zero Actor calls (FR-AU-6)", async () => {
    // Joiners come from the brain SERVICE (S1-25), not from fixture data or direct SQL.
    const joiners = (await w.brain.joiners(T, { anchor: fixture.anchor_date, windowDays: 30 })).map((j) => j.id);
    expect([...joiners].sort()).toEqual(["per_hadi", "per_mira", "per_yusuf"]);
    const msgs = await w.rt.dryRun(T, flow.versionId, ["per_yusuf", "per_mira", "per_hadi"].filter((id) => joiners.includes(id)));
    expect(msgs.map((m) => `${m.personId}:${m.step}`)).toEqual(["per_yusuf:a1", "per_yusuf:a2", "per_mira:a1", "per_mira:a2", "per_hadi:a1", "per_hadi:a2"]);
    expect(msgs[0]).toMatchObject({ to: addr("per_yusuf"), subject: "Welcome, Yusuf: your AI skills course" });
    expect(await w.q("SELECT 1 FROM ops.actor_ops")).toEqual([]);
    expect(w.sim.calls.filter((c) => c.identity === "write")).toEqual([]);
  });

  it("person.joined (signed Sim directory webhook) → week-1 invite through the flow gate with a signed completion link", async () => {
    const hook = await w.sim.control.addJoiner(person("per_yusuf"));
    expect(await w.rt.ingestDirectoryWebhook(T, w.sim.webhooks, hook.raw, hook.headers)).toHaveLength(1);
    // A replayed delivery is rejected and starts nothing.
    expect(await w.rt.ingestDirectoryWebhook(T, w.sim.webhooks, hook.raw, hook.headers)).toEqual([]);
    expect((await events(w, "flow.webhook_rejected")).at(-1)?.payload).toMatchObject({ reason: "replay" });
    // A second person.joined for the same person does not start a second run.
    expect(await w.rt.onPersonJoined(T, "per_yusuf")).toEqual([]);

    await w.rt.runDue();
    expect(await sentTo(w, "per_yusuf")).toEqual([]); // due on the first day (7 Dec), not before
    w.clock.set(new Date("2026-12-07T06:00:00.000Z"));
    await w.rt.runDue();
    const sent = await sentTo(w, "per_yusuf");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe("Welcome, Yusuf: your AI skills course");
    const body = (await w.sim.read.mail.getSentItem({ kind: "mail", id: sent[0]!.id }))!.body;
    expect(body).toContain("https://course.example.test/?t=");
    expect(await w.q("SELECT 1 FROM ops.completion_tokens WHERE person_id = 'per_yusuf'")).toHaveLength(1);
    const [op] = await w.q<{ id: string; issuer: string; op: string; flow_version_id: string; idempotency_key: string; state: string }>(
      "SELECT id, issuer, op, flow_version_id, idempotency_key, state FROM ops.actor_ops");
    expect(op).toMatchObject({ issuer: "svc:flow-gate", op: "mail.send_template", flow_version_id: flow.versionId, state: "done", idempotency_key: `${flow.flowId}:v1:per_yusuf:a1` });
    expect(await verifyOp({ client: w.db.client, mail: w.sim.read.mail, env: "test", sim: true }, T, op!.id)).toMatchObject({ outcome: "ok" });
    expect((await events(w, "flow.step.late")).at(-1)?.payload).toMatchObject({ step: "a1", delay_ms: 3_600_000 });
  });

  it("the week-3 'not completed' reminder fires once and never again (max_per_person = 1)", async () => {
    w.clock.advance(21 * DAY + 60_000);
    await w.rt.runDue();
    const sent = await sentTo(w, "per_yusuf");
    expect(sent.map((m) => m.subject)).toEqual(["Welcome, Yusuf: your AI skills course", "Reminder, Yusuf: your AI skills course"]);
    // Re-firing the step, re-running the worker, or re-triggering the person sends nothing more.
    const [run] = await w.q<{ id: string }>("SELECT id FROM flow.runs WHERE subject_id = 'per_yusuf'");
    await w.rt.runStep({ tenantId: T, runId: run!.id, step: "a2" });
    w.clock.advance(30 * DAY);
    await w.rt.runDue();
    await w.rt.onPersonJoined(T, "per_yusuf");
    await w.rt.runDue();
    expect(await sentTo(w, "per_yusuf")).toHaveLength(2);
  });

  it("course.completed (valid signed token) → owner notified; no reminder for someone who finished", async () => {
    w.clock.set(new Date("2027-02-01T08:00:00.000Z"));
    await w.rt.onPersonJoined(T, "per_mira"); // start date already past → invite now
    await w.rt.runDue();
    const [invite] = await sentTo(w, "per_mira");
    const token = tokenIn((await w.sim.read.mail.getSentItem({ kind: "mail", id: invite!.id }))!.body)!;
    const r = await redeem({ client: w.db.client, key: completionKey, env: "test", sim: true, now: () => w.clock.now() }, token);
    if (!r.ok) throw new Error(`redeem failed: ${r.reason}`);
    await w.rt.onCourseCompleted(T, { runId: r.claims.run_id, personId: r.claims.person_id, courseVersion: r.claims.course_version });
    await w.rt.onCourseCompleted(T, { runId: r.claims.run_id, personId: r.claims.person_id, courseVersion: r.claims.course_version }); // duplicate event
    await w.rt.runDue();
    // S1-25: the completion is a CONFIRMED brain fact (system:completion), recorded once despite the duplicate event.
    const facts = (await w.brain.facts(T, { subject: "per_mira" })).filter((f) => f.predicate === "course_completed");
    expect(facts).toEqual([expect.objectContaining({ status: "confirmed", source: "system:completion", confirmedBy: "system:completion", objectValue: r.claims.course_version })]);
    expect(await w.brain.hasCompleted(T, "per_mira", r.claims.course_version)).toBe(true);
    expect((await events(w, "brain.fact_recorded")).map((e) => e.payload)).toEqual([expect.objectContaining({ event: "course.completed", subject_id: "per_mira" })]);
    const notes = await w.q<{ recipient_id: string; detail: { person_id: string } }>("SELECT recipient_id, detail FROM flow.notifications");
    expect(notes).toEqual([{ recipient_id: "per_noor", detail: expect.objectContaining({ person_id: "per_mira" }) }]);
    expect((await events(w, "flow.owner_notified"))).toHaveLength(1);
    w.clock.advance(22 * DAY);
    await w.rt.runDue();
    expect((await sentTo(w, "per_mira")).map((m) => m.subject)).toEqual(["Welcome, Mira: your AI skills course"]);
    const [c1] = await w.q<{ state: string }>("SELECT st.state FROM flow.run_steps st JOIN flow.runs r ON r.id = st.run_id WHERE r.subject_id = 'per_mira' AND st.step_key = 'c1'");
    expect(c1!.state).toBe("skipped");
  });

  it("T-AU-08: a version is immutable; an edit is a new version that needs its OWN standing approval", async () => {
    await expect(w.db.client.query("UPDATE flow.flow_versions SET definition = definition || '{\"name\":\"x\"}' WHERE id = $1", [flow.versionId])).rejects.toThrow(/INV-11/);
    await expect(w.db.client.query("DELETE FROM flow.flow_versions WHERE id = $1", [flow.versionId])).rejects.toThrow(/INV-11/);
    const edited = newJoinerFlow({ rate_limit: { sends_per_day: 20 } });
    const v2 = await w.rt.saveVersion({ tenantId: T, ownerId: "per_noor", flowId: flow.flowId, definition: edited });
    expect(v2.version).toBe(2);
    const [v1row] = await w.q<{ state: string; sha256: Buffer }>("SELECT state, sha256 FROM flow.flow_versions WHERE id = $1", [flow.versionId]);
    expect(v1row!.state).toBe("active"); // the running version is untouched
    expect(v1row!.sha256.toString("hex")).not.toBe(v2.sha256);
    // The flow gate cannot run v2 under v1's seal.
    const content = { from: NOOR, to: [addr("per_hadi")], cc: [], subject: "Welcome, Hadi: your AI skills course", body: "x" };
    const env = signEnvelope(flowGateKey.signing, { op_id: "aop_v2_probe", tenant_id: T, op: "mail.send_template", approval_id: flow.approvalId, flow_version_id: v2.versionId,
      run_id: "run_probe", payload_sha256: mailContentHash(content), idempotency_key: "probe:v2", exp: Math.floor(w.clock.now().getTime() / 1000) + 600 });
    expect(await w.actor.submit(env, content)).toMatchObject({ status: "refused", reason: "missing_seal" });
    // Activating v2 needs a FRESH standing approval (new hash); it retires v1, whose seal then moves nothing.
    const { approval } = await w.rt.requestActivation(T, v2.versionId);
    expect(approval.id).not.toBe(flow.approvalId);
    expect(approval.contentSha256).toBe(v2.sha256);
    await expect(w.rt.activate(T, v2.versionId, approval.id)).rejects.toThrow(/not sealed/);
    await expect(w.rt.activate(T, v2.versionId, flow.approvalId)).rejects.toThrow(/not sealed|another version/);
    const ctx = { env: "test" as const, sim: true, now: () => w.clock.now() };
    for (const who of approval.requiredApprovers) {
      await signoff(w.db.client, { tenantId: T, approvalId: approval.id, approverId: who, decided: "approve", channel: "in_app_control", sessionId: `ses_${who}` }, ctx);
    }
    await w.rt.activate(T, v2.versionId, approval.id);
    expect((await w.q<{ id: string; state: string }>("SELECT id, state FROM flow.flow_versions ORDER BY version")).map((r) => r.state)).toEqual(["retired", "active"]);
    const env1 = signEnvelope(flowGateKey.signing, { op_id: "aop_v1_probe", tenant_id: T, op: "mail.send_template", approval_id: flow.approvalId, flow_version_id: flow.versionId,
      run_id: "run_probe", payload_sha256: mailContentHash(content), idempotency_key: "probe:v1", exp: Math.floor(w.clock.now().getTime() / 1000) + 600 });
    expect(await w.actor.submit(env1, content)).toMatchObject({ status: "refused", reason: "missing_seal" });
  });
});

describe("T-RT-01: person.joined sends the invite once per idempotency key across a forced restart", () => {
  const T = "ten_flow2";
  let w: World;
  beforeAll(async () => { w = await world(T); });
  afterAll(async () => w?.close());

  it("a crash after the Actor sent but before the step committed re-sends nothing after restart", async () => {
    let crashes = 0;
    const crashing = await w.restart({ afterSubmit: () => { if (crashes++ === 0) throw new Error("simulated crash after send"); } });
    const f = await w.activeFlow();
    w.clock.set(new Date("2026-12-21T06:00:00.000Z"));
    await crashing.onPersonJoined(T, "per_hadi");
    await crashing.runDue(); // job fails after the Actor sent: graphile keeps it for retry
    expect(await sentTo(w, "per_hadi")).toHaveLength(1);
    const [step] = await w.q<{ state: string }>("SELECT state FROM flow.run_steps WHERE step_key = 'a1'");
    expect(step!.state).toBe("scheduled");
    // "Restart": a brand-new runtime on a new pool picks the retry up once its backoff is due.
    const fresh = await w.restart();
    w.clock.advance(10 * 60_000);
    await fresh.runDue();
    expect(await sentTo(w, "per_hadi")).toHaveLength(1);
    expect(w.sim.calls.filter((c) => c.method === "send" && c.ok)).toHaveLength(1);
    const ops = await w.q<{ state: string; idempotency_key: string }>("SELECT state, idempotency_key FROM ops.actor_ops");
    expect(ops).toEqual([{ state: "done", idempotency_key: `${f.flowId}:v1:per_hadi:a1` }]);
    const [after] = await w.q<{ state: string }>("SELECT state FROM flow.run_steps WHERE step_key = 'a1'");
    expect(after!.state).toBe("done");
    expect((await readEvents(w.db.client, T)).filter((e) => e.eventType === "actor.op.accepted")).toHaveLength(1);
  });
});

describe("rate limit pauses the flow (FR-AU-12); payroll refused at activate and at run; audit atomic", () => {
  const T = "ten_flow3";
  let w: World;
  beforeAll(async () => { w = await world(T); });
  afterAll(async () => w?.close());

  it("exceeding sends_per_day pauses the version, raises an alert and holds the step", async () => {
    const f = await w.activeFlow(newJoinerFlow({ rate_limit: { sends_per_day: 1 } }));
    w.clock.set(new Date("2027-01-10T08:00:00.000Z"));
    await w.rt.onPersonJoined(T, "per_yusuf");
    await w.rt.onPersonJoined(T, "per_mira");
    await w.rt.runDue();
    expect((await sentTo(w, "per_yusuf")).length + (await sentTo(w, "per_mira")).length).toBe(1);
    const [v] = await w.q<{ state: string }>("SELECT state FROM flow.flow_versions WHERE id = $1", [f.versionId]);
    expect(v!.state).toBe("paused");
    expect(await w.q("SELECT kind, severity FROM ops.alerts")).toEqual([{ kind: "flow.rate_limited", severity: "warning" }]);
    expect((await w.q<{ state: string }>("SELECT state FROM flow.run_steps WHERE step_key = 'a1' ORDER BY state")).map((r) => r.state)).toEqual(["done", "held"]);
    expect((await events(w, "flow.paused"))).toHaveLength(1);
  });

  it("a payroll version smuggled into the DB is refused at activation (R-DOM-001)", async () => {
    const def = newJoinerFlow({ domain: "payroll" });
    await w.db.client.query("INSERT INTO flow.flows (id, tenant_id, owner_id, name, domain) VALUES ('flw_pay', $1, 'per_noor', 'Payroll', 'payroll')", [T]);
    await w.db.client.query(`INSERT INTO flow.flow_versions (id, tenant_id, flow_id, version, definition, sha256, state, created_by)
      VALUES ('flv_pay_v1', $1, 'flw_pay', 1, $2, $3, 'draft', 'per_noor')`, [T, JSON.stringify(def), Buffer.from(definitionHash(def), "hex")]);
    await expect(w.rt.requestActivation(T, "flv_pay_v1")).rejects.toMatchObject({ ruleId: "R-DOM-001" });
    expect(await w.q("SELECT 1 FROM ops.approvals WHERE flow_version_id = 'flv_pay_v1'")).toEqual([]);
  });

  it("…and a payroll version forced live with a forged seal is still refused at run: the per-step policy gate sends nothing", async () => {
    await w.db.client.query("UPDATE flow.flow_versions SET state = 'retired' WHERE state IN ('active','paused')");
    const def = (await w.q<{ definition: unknown; sha256: Buffer }>("SELECT definition, sha256 FROM flow.flow_versions WHERE id = 'flv_pay_v1'"))[0]!;
    await w.db.client.query(`INSERT INTO ops.decisions (id, tenant_id, correlation_id, action_type, request, outcome, rule_id, policy_version)
      VALUES ('dec_forged', $1, 'x', 'flow.activate', '{}', 'refuse', 'R-DOM-001', (SELECT id FROM ops.policy_versions LIMIT 1))`, [T]);
    await w.db.client.query(`INSERT INTO ops.approvals (id, tenant_id, decision_id, kind, op, content_sha256, canonical, required_approvers, flow_version_id, state, sealed_at, expires_at)
      VALUES ('apv_forged', $1, 'dec_forged', 'standing', 'flow.activate', $2, '{}', '{}', 'flv_pay_v1', 'sealed', now(), now() + interval '10 years')`, [T, def.sha256]);
    await w.db.client.query("UPDATE flow.flow_versions SET state = 'active', standing_approval_id = 'apv_forged' WHERE id = 'flv_pay_v1'");
    await w.db.client.query("INSERT INTO flow.trigger_subscriptions (tenant_id, flow_version_id, trigger) VALUES ($1, 'flv_pay_v1', 'person.joined')", [T]);
    const before = w.sim.calls.filter((c) => c.method === "send").length;
    await w.rt.onPersonJoined(T, "per_hadi");
    await w.rt.runDue();
    expect(w.sim.calls.filter((c) => c.method === "send").length).toBe(before);
    expect((await events(w, "flow.step.refused")).at(-1)?.payload).toMatchObject({ step: "a1", rule_id: "R-DOM-001" });
  });

  it("audit is in the same transaction: a failing audit insert leaves no run and no step", async () => {
    await w.db.client.query("UPDATE flow.flow_versions SET state = 'retired' WHERE id = 'flv_pay_v1'");
    await w.activeFlow();
    await w.db.client.query(`CREATE FUNCTION public.fail_sched() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.event_type = 'flow.step.scheduled' THEN RAISE EXCEPTION 'injected audit failure'; END IF; RETURN NEW; END $$`);
    await w.db.client.query("CREATE TRIGGER fail_sched BEFORE INSERT ON audit.events FOR EACH ROW EXECUTE FUNCTION public.fail_sched()");
    try {
      await expect(w.rt.onPersonJoined(T, "per_karim")).rejects.toThrow(/injected audit failure/);
    } finally {
      await w.db.client.query("DROP TRIGGER fail_sched ON audit.events; DROP FUNCTION public.fail_sched()");
    }
    expect(await w.q("SELECT 1 FROM flow.runs WHERE subject_id = 'per_karim'")).toEqual([]);
    expect(await w.q("SELECT 1 FROM graphile_worker.jobs WHERE key LIKE '%per_karim%'")).toEqual([]);
    expect(await w.rt.onPersonJoined(T, "per_karim")).toHaveLength(1);
    expect(await verifyChain(w.db.client, T)).toMatchObject({ ok: true });
  });
});
