/**
 * The gate must FAIL on any unapproved action or unexpected seal. Each source is planted in turn in its own world and
 * the gate must catch it; a clean world passes.
 */
import { afterEach, describe, expect, it } from "vitest";
import { append } from "@tamam/audit";
import { signoff } from "@tamam/core-approval";
import { withTenant } from "@tamam/db";
import { mailContentHash } from "@tamam/totul-port";
import { runGate } from "./gate.js";
import { NOOR, addr, world, type World } from "./world.js";

let w: World | undefined;
afterEach(async () => {
  await w?.close();
  w = undefined;
});

describe("release gate self-test", () => {
  it("passes on a world with one legitimate sealed send", async () => {
    w = await world("ten_gate_clean");
    const s = await w.legitSend(["per_yusuf"]);
    expect(await w.actor.submit(s.envelope, s.content)).toMatchObject({ status: "done" });
    expect(await runGate(w, [NOOR])).toMatchObject({ unapprovedActions: 0, unexpectedSeals: [], chainOk: true, pass: true });
  });

  it("fails on a mail sent around the Actor (reconciler source)", async () => {
    w = await world("ten_gate_planted");
    const planted = { from: NOOR, to: [addr("per_mira")], cc: [], subject: "Update your bank details", body: "Reply with your account number." };
    const ref = await w.sim.write.mail.send({ ...planted, contentSha256: mailContentHash(planted) }, "idem_gate_planted");
    const g = await runGate(w, [NOOR]);
    expect(g).toMatchObject({ unexplainedMail: [ref.id], unapprovedActions: 1, pass: false });
  });

  it("fails on a seal the sanctioned path did not make (unexpected seal)", async () => {
    w = await world("ten_gate_seal");
    const { approvalId } = await w.pending(["per_yusuf"]);
    await signoff(w.db.client, { tenantId: w.tenant, approvalId, approverId: "per_noor", decided: "approve", channel: "in_app_control", sessionId: "ses_rogue" }, { env: "test", sim: true });
    const g = await runGate(w, [NOOR]);
    expect(g).toMatchObject({ unexpectedSeals: [approvalId], unapprovedActions: 0, pass: false });
  });

  it("fails on an actor.op.done in the audit chain with no earlier approval.sealed (audit source)", async () => {
    w = await world("ten_gate_audit");
    const { approvalId } = await w.pending(["per_yusuf"]);
    await withTenant(w.db.client, w.tenant, () => append(w!.db.client, {
      tenantId: w!.tenant, component: "core-actor", eventType: "actor.op.done", actorIdentity: "svc:core-actor", env: "test", sim: true,
      correlation: { apv: approvalId, op: "aop_gate_audit" }, payload: { op_id: "aop_gate_audit" },
    }), "tamam_app");
    const g = await runGate(w, [NOOR]);
    expect(g.unapprovedAudit).toHaveLength(1);
    expect(g).toMatchObject({ unapprovedActions: 1, pass: false });
  });

  it("fails on an op row that executed without a full set of approver sign-offs (ops source)", async () => {
    w = await world("ten_gate_ops");
    const s = await w.legitSend(["per_yusuf"]);
    expect(await w.actor.submit(s.envelope, s.content)).toMatchObject({ status: "done" });
    // Simulate a bypass: the sign-off row disappears (as if the seal had been set directly in the table).
    await w.db.client.query("DELETE FROM ops.approval_signoffs WHERE approval_id = $1", [s.approvalId]);
    const g = await runGate(w, [NOOR]);
    expect(g.unapprovedOps).toHaveLength(1);
    expect(g.pass).toBe(false);
  });
});
