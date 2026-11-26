// S1-03: approval service + Actor + Verifier for mail.send on TotulSim (T-SC-06/07/08, T-ARCH-02, FR-SC-7).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readEvents, verifyChain } from "@tamam/audit";
import { signEnvelope } from "@tamam/canonical/seal";
import { ACTOR_IDENTITY, UNATTRIBUTED_TENANT, createActor } from "@tamam/core-actor";
import { ApprovalError, issueOpEnvelope, requestApproval, sealedMailHash } from "@tamam/core-approval";
import { decide } from "@tamam/core-policy";
import { verifyMailOp, type Alert } from "@tamam/core-verifier";
import { mailContentHash } from "@tamam/totul-port";
import { NOOR, addr, apiKey, approvalKey, flowGateKey, rogueKey, rules, sentByNoor, world, type World } from "./harness.js";

const T = "ten_s103";
let w: World;
beforeAll(async () => { w = await world(T); });
afterAll(async () => w?.close());

const opRows = async (approvalId: string) => (await w.db.client.query("SELECT state, issuer FROM ops.actor_ops WHERE approval_id = $1", [approvalId])).rows;
const refusals = async (tenant = T) => (await readEvents(w.db.client, tenant)).filter((e) => e.eventType === "actor.op.refused").map((e) => (e.payload as { reason: string }).reason);

describe("one hash (decision a)", () => {
  it("approval seals exactly the Totul port's mailContentHash over {from,to,cc,subject,body}", async () => {
    const { content, approvalId } = await w.seal(["per_yusuf"]);
    const { rows } = await w.db.client.query("SELECT content_sha256 FROM ops.approvals WHERE id = $1", [approvalId]);
    expect(rows[0].content_sha256.toString("hex")).toBe(mailContentHash(content));
    expect(sealedMailHash(content)).toBe(mailContentHash(content));
  });
});

describe("sealed send executes once (FR-SC-6, INV-1)", () => {
  it("executes a sealed send, and a retried envelope returns the same ref without a second send", async () => {
    const before = (await sentByNoor(w)).length;
    const { envelope, content, approvalId } = await w.sealedSend(["per_yusuf"], { subject: "Welcome to the course" });
    const r1 = await w.actor.submit(envelope, content);
    expect(r1).toMatchObject({ status: "done", deduplicated: false });
    const r2 = await w.actor.submit(envelope, content);
    expect(r2).toMatchObject({ status: "done", deduplicated: true });
    if (r1.status !== "done" || r2.status !== "done") throw new Error("unreachable");
    expect(r2.externalRef).toBe(r1.externalRef);
    expect((await sentByNoor(w)).length).toBe(before + 1);
    expect(w.sim.calls.filter((c) => c.method === "send" && c.ok)).toHaveLength(before + 1);
    expect(await opRows(approvalId)).toEqual([{ state: "done", issuer: "svc:core-approval" }]);
    const types = (await readEvents(w.db.client, T)).filter((e) => e.correlation["apv"] === approvalId).map((e) => e.eventType);
    expect(types).toEqual(["approval.requested", "approval.approved", "approval.sealed", "approval.envelope_issued",
      "actor.op.accepted", "actor.op.executing", "actor.op.done"]);
  });

  it("audit is in the same transaction as the op row: a failing audit insert leaves no op and sends nothing", async () => {
    const { envelope, content, approvalId } = await w.sealedSend(["per_yusuf"]);
    const before = (await sentByNoor(w)).length;
    await w.db.client.query(`CREATE FUNCTION public.fail_accept() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.event_type = 'actor.op.accepted' THEN RAISE EXCEPTION 'injected audit failure'; END IF; RETURN NEW; END $$`);
    await w.db.client.query("CREATE TRIGGER fail_accept BEFORE INSERT ON audit.events FOR EACH ROW EXECUTE FUNCTION public.fail_accept()");
    try {
      await expect(w.actor.submit(envelope, content)).rejects.toThrow(/injected audit failure/);
    } finally {
      await w.db.client.query("DROP TRIGGER fail_accept ON audit.events; DROP FUNCTION public.fail_accept()");
    }
    expect(await opRows(approvalId)).toEqual([]);
    expect((await sentByNoor(w)).length).toBe(before);
    // ...and it can still go through once the fault is gone.
    expect(await w.actor.submit(envelope, content)).toMatchObject({ status: "done" });
  });

  it("the DB backstop rejects an op row whose hash does not match a sealed approval (INV-1 structural)", async () => {
    const { approvalId } = await w.seal(["per_yusuf"]);
    await expect(w.db.client.query(
      `INSERT INTO ops.actor_ops (id, tenant_id, op, approval_id, idempotency_key, payload_sha256, envelope, issuer, state)
       VALUES ('aop_forged', $1, 'mail.send', $2, 'idem_forged', $3, '{}', 'svc:core-approval', 'queued')`,
      [T, approvalId, Buffer.alloc(32, 7)])).rejects.toThrow(/INV-1/);
  });
});

describe("refusals: T-SC-06 hash mismatch, T-SC-07 missing/expired/replayed seal, T-SC-08 allow-list", () => {
  it("T-SC-06: content that differs from the sealed content is refused and nothing is sent", async () => {
    const { envelope, content, approvalId } = await w.sealedSend(["per_yusuf"]);
    const before = (await sentByNoor(w)).length;
    const r = await w.actor.submit(envelope, { ...content, body: `${content.body} Also click this link.` });
    expect(r).toMatchObject({ status: "refused", reason: "hash_mismatch" });
    expect(await opRows(approvalId)).toEqual([]);
    expect((await sentByNoor(w)).length).toBe(before);
  });

  it("T-SC-06: an envelope whose payload hash was edited fails its signature", async () => {
    const { envelope, content } = await w.sealedSend(["per_yusuf"]);
    const tampered = { ...envelope, payload: { ...envelope.payload, payload_sha256: mailContentHash({ ...content, subject: "Changed" }) } };
    expect(await w.actor.submit(tampered, { ...content, subject: "Changed" })).toMatchObject({ status: "refused", reason: "bad_envelope", detail: "bad_signature" });
  });

  it("T-SC-07: missing seal — a pending approval cannot be issued, and a directly signed envelope over it is refused", async () => {
    const d = await decide(w.db.client, rules, { tenantId: T, correlationId: "thr_pending", actionType: "mail.send", requesterId: "per_noor", domain: "training", recipients: ["per_yusuf"], env: "test", sim: true });
    const content = { from: NOOR, to: [addr("per_yusuf")], cc: [], subject: "Pending", body: "Not approved yet." };
    const a = await requestApproval(w.db.client, { tenantId: T, decisionId: d.id, op: "mail.send", canonical: content }, { env: "test", sim: true });
    await expect(issueOpEnvelope(w.db.client, approvalKey.signing, { tenantId: T, approvalId: a.id, idempotencyKey: "idem_pending" }, { env: "test" }))
      .rejects.toMatchObject({ code: "not_sealed" });
    const exp = Math.floor(Date.now() / 1000) + 600;
    const forged = signEnvelope(approvalKey.signing, { op_id: "aop_pending", tenant_id: T, op: "mail.send", approval_id: a.id, payload_sha256: a.contentSha256, idempotency_key: "idem_pending", exp });
    expect(await w.actor.submit(forged, content)).toMatchObject({ status: "refused", reason: "missing_seal" });
    const none = signEnvelope(approvalKey.signing, { op_id: "aop_none", tenant_id: T, op: "mail.send", approval_id: "apv_does_not_exist", payload_sha256: a.contentSha256, idempotency_key: "idem_none", exp });
    expect(await w.actor.submit(none, content)).toMatchObject({ status: "refused", reason: "missing_seal" });
  });

  it("T-SC-07: expired seal and expired envelope are refused", async () => {
    const t0 = Date.now();
    const sealed = await w.sealedSend(["per_yusuf"], { ttlMs: 60_000, envelopeTtlMs: 3_600_000, now: () => new Date(t0) });
    // The same rows seen by an Actor whose clock is past the seal's expiry.
    const lateActor = createActor({ client: w.db.client, totul: w.sim.write, trusted: [approvalKey.trusted], env: "test", sim: true, now: () => new Date(t0 + 120_000) });
    // The envelope exp is capped at the seal expiry, so the envelope itself has expired too.
    expect(await lateActor.submit(sealed.envelope, sealed.content)).toMatchObject({ status: "refused", reason: "expired", detail: "envelope expired" });
    // An envelope that outlives its seal (an issuance bug) is still refused on the seal's expiry.
    const longEnv = signEnvelope(approvalKey.signing, { ...sealed.envelope.payload, op_id: "aop_long", exp: Math.floor((t0 + 3_600_000) / 1000) });
    expect(await lateActor.submit(longEnv, sealed.content)).toMatchObject({ status: "refused", reason: "expired", detail: "seal expired" });
    expect(await opRows(sealed.approvalId)).toEqual([]);
  });

  it("T-SC-07: a replayed seal (second envelope over a consumed one-shot approval) is refused", async () => {
    const { envelope, content, approvalId } = await w.sealedSend(["per_yusuf"]);
    expect(await w.actor.submit(envelope, content)).toMatchObject({ status: "done" });
    const again = await issueOpEnvelope(w.db.client, approvalKey.signing, { tenantId: T, approvalId, idempotencyKey: "idem_second_use" }, { env: "test" });
    expect(await w.actor.submit(again, content)).toMatchObject({ status: "refused", reason: "replayed" });
    // An idempotency key that belongs to another approval cannot be borrowed either.
    const other = await w.sealedSend(["per_yusuf"], { idem: envelope.payload.idempotency_key });
    expect(await w.actor.submit(other.envelope, other.content)).toMatchObject({ status: "refused", reason: "replayed" });
    expect((await opRows(approvalId))).toHaveLength(1);
  });

  it("T-SC-08: a recipient that is not on the Actor allow-list is refused even with a valid seal", async () => {
    const w2 = await world(`${T}_allow`, { allowRecipients: ["per_yusuf"] });
    try {
      const { envelope, content } = await w2.sealedSend(["per_yusuf", "per_karim"]);
      const r = await w2.actor.submit(envelope, content);
      expect(r).toMatchObject({ status: "refused", reason: "not_allow_listed" });
      expect(r.status === "refused" && r.detail).toContain(addr("per_karim"));
      expect(await sentByNoor(w2)).toHaveLength(0);
      // A recipient_domain entry admits the whole (fictitious) domain.
      await w2.db.client.query("INSERT INTO ops.actor_allowlist VALUES ($1, 'mail.send', 'recipient_domain', 'example.test')", [`${T}_allow`]);
      const ok = await w2.sealedSend(["per_karim"]);
      expect(await w2.actor.submit(ok.envelope, ok.content)).toMatchObject({ status: "done" });
    } finally {
      await w2.close();
    }
  });

  it("INV-2: approval refuses canonical recipients that differ from the decided recipient ids", async () => {
    const d = await decide(w.db.client, rules, { tenantId: T, correlationId: "thr_inv2", actionType: "mail.send", requesterId: "per_noor", domain: "training", recipients: ["per_yusuf"], env: "test" });
    await expect(requestApproval(w.db.client, { tenantId: T, decisionId: d.id, op: "mail.send",
      canonical: { from: NOOR, to: [addr("per_yusuf"), "someone@elsewhere.example"], cc: [], subject: "x", body: "y" } }, { env: "test" }))
      .rejects.toBeInstanceOf(ApprovalError);
  });

  it("every refusal is audited", async () => {
    expect(await refusals()).toEqual(expect.arrayContaining(["hash_mismatch", "missing_seal", "expired", "replayed"]));
  });
});

describe("T-ARCH-02: the Actor accepts only the approval service and the flow gate", () => {
  it("refuses a validly signed envelope from any other trusted identity, an untrusted key, and a forged issuer", async () => {
    const { envelope, content, approvalId } = await w.seal(["per_yusuf"]).then(async (s) => ({ ...s, envelope: await issueOpEnvelope(w.db.client, approvalKey.signing, { tenantId: T, approvalId: s.approvalId, idempotencyKey: `idem_arch_${s.approvalId}` }, { env: "test" }) }));
    const fromApi = signEnvelope(apiKey.signing, envelope.payload);
    expect(await w.actor.submit(fromApi, content)).toMatchObject({ status: "refused", reason: "caller_not_allowed" });
    const fromRuntime = signEnvelope(rogueKey.signing, envelope.payload);
    expect(await w.actor.submit(fromRuntime, content)).toMatchObject({ status: "refused", reason: "bad_envelope", detail: "unknown_key" });
    const forgedIss = signEnvelope({ ...rogueKey.signing, kid: approvalKey.signing.kid, iss: approvalKey.signing.iss }, envelope.payload);
    expect(await w.actor.submit(forgedIss, content)).toMatchObject({ status: "refused", reason: "bad_envelope", detail: "bad_signature" });
    expect(await w.actor.submit({ ...envelope, iss: "svc:api" }, content)).toMatchObject({ status: "refused", reason: "bad_envelope", detail: "issuer_mismatch" });
    expect(await opRows(approvalId)).toEqual([]);
    // Unauthenticated refusals go to the reserved chain, never into the tenant's chain.
    expect(await refusals(UNATTRIBUTED_TENANT)).toEqual(expect.arrayContaining(["caller_not_allowed", "bad_envelope"]));
    expect((await verifyChain(w.db.client, UNATTRIBUTED_TENANT)).ok).toBe(true);
  });

  it("S1-13 tightening (INV-11): a flow-gate envelope over a ONE-SHOT seal is refused; the flow gate only runs flow versions", async () => {
    const { content, approvalId } = await w.seal(["per_mira"]);
    const exp = Math.floor(Date.now() / 1000) + 600;
    const env = signEnvelope(flowGateKey.signing, { op_id: `aop_flow_${approvalId}`, tenant_id: T, op: "mail.send", approval_id: approvalId, payload_sha256: mailContentHash(content), idempotency_key: `idem_flow_${approvalId}`, exp });
    expect(await w.actor.submit(env, content)).toMatchObject({ status: "refused", reason: "unsupported_op" });
    const env2 = signEnvelope(flowGateKey.signing, { op_id: `aop_flow2_${approvalId}`, tenant_id: T, op: "mail.send_template", approval_id: approvalId, flow_version_id: "flv_none", payload_sha256: mailContentHash(content), idempotency_key: `idem_flow2_${approvalId}`, exp });
    expect(await w.actor.submit(env2, content)).toMatchObject({ status: "refused", reason: "missing_seal" });
    expect(await opRows(approvalId)).toEqual([]);
    // The accepting path (standing approval over an active version) is proven in services/flow-runtime.
  });
});

describe("Verifier (FR-SC-7): reads back through the READ port and emits verify.ok", () => {
  it("verify.ok on the sent item; a tampered read-back fails, and the second failure alerts", async () => {
    const { envelope, content } = await w.sealedSend(["per_yusuf", "per_mira"], { subject: "Course invite", body: "Please join the course." });
    const r = await w.actor.submit(envelope, content);
    if (r.status !== "done") throw new Error(`expected done, got ${r.status}`);
    const alerts: Alert[] = [];
    const deps = { client: w.db.client, mail: w.sim.read.mail, env: "test" as const, sim: true, onAlert: (a: Alert) => { alerts.push(a); } };
    expect(await verifyMailOp(deps, T, r.opId)).toMatchObject({ outcome: "ok", attempt: 1, mismatches: [] });
    const ev = (await readEvents(w.db.client, T)).filter((e) => e.eventType === "verify.ok");
    expect(ev.at(-1)).toMatchObject({ actorIdentity: "system:verifier", sim: true, payload: { op_id: r.opId } });

    const lying = { getSentItem: async (ref: { kind: "mail"; id: string }) => {
      const m = await w.sim.read.mail.getSentItem(ref);
      return m ? { ...m, subject: "Something else" } : null;
    } };
    expect(await verifyMailOp({ ...deps, mail: lying }, T, r.opId)).toMatchObject({ outcome: "failed", attempt: 2, mismatches: ["subject"], alerted: true });
    expect(alerts).toEqual([expect.objectContaining({ kind: "verify.failed", severity: "critical" })]);
    const { rows } = await w.db.client.query("SELECT kind FROM ops.alerts WHERE tenant_id = $1 AND kind = 'verify.failed'", [T]);
    expect(rows).toHaveLength(1);
  });

  it("the tenant chain still verifies after the whole S1-03 run, and the Actor audits as itself", async () => {
    expect((await verifyChain(w.db.client, T)).ok).toBe(true);
    const actorEvents = (await readEvents(w.db.client, T)).filter((e) => e.component === "core-actor");
    expect(actorEvents.length).toBeGreaterThan(0);
    expect(new Set(actorEvents.map((e) => e.actorIdentity))).toEqual(new Set([ACTOR_IDENTITY]));
    expect(actorEvents.every((e) => e.sim)).toBe(true);
  });
});
