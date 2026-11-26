// decide() against Postgres: runs as tamam_policy, reads confirmed facts + permission sets only, records versions,
// writes the decision and its audit event in one transaction.
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { readEvents, verifyChain } from "@tamam/audit";
import { loadFixture, withTenant } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { loadRules } from "@tamam/policy-rules";
import { decide, registerPolicyVersion, type PolicyRequest } from "../src/index.js";

const T = "ten_policy";
const rules = loadRules();
let db: Awaited<ReturnType<typeof freshDatabase>>;
beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  await loadFixture(db.client, T);
  await registerPolicyVersion(db.client, rules, "human:usr_admin");
});
afterAll(async () => db?.drop());

const req = (over: Partial<PolicyRequest> = {}): PolicyRequest => ({
  tenantId: T, correlationId: "thr_1", actionType: "mail.send", requesterId: "per_noor", domain: "training",
  recipients: ["per_yusuf"], env: "test", ...over,
});

describe("decide (T-PO-02, FR-PO-1, INV-12/14)", () => {
  it("allows Noor's internal mail with her own approval, recording policy + permission versions", async () => {
    const d = await decide(db.client, rules, req());
    expect(d).toMatchObject({ outcome: "allow_with_owner_approval", ruleId: "R-MAIL-001", requiredApprovers: ["per_noor"],
      policyVersion: rules.id, permissionSet: "ps_training_lead", permissionVersion: 1 });
    const { rows } = await db.client.query("SELECT policy_version, permission_set, permission_version, outcome FROM ops.decisions WHERE id = $1", [d.id]);
    expect(rows).toEqual([{ policy_version: rules.id, permission_set: "ps_training_lead", permission_version: 1, outcome: "allow_with_owner_approval" }]);
  });
  it("flow.activate resolves the approver matrix from confirmed facts: owner + her manager", async () => {
    const d = await decide(db.client, rules, req({ actionType: "flow.activate", recipients: ["per_yusuf", "per_mira"] }));
    expect(d).toMatchObject({ outcome: "needs_approvals", ruleId: "R-FLOW-001", requiredApprovers: ["per_noor", "per_karim"] });
  });
  it("refuses an external recipient (not a confirmed tenant person)", async () => {
    const d = await decide(db.client, rules, req({ recipients: ["per_yusuf", "ext_unknown_person"] }));
    expect(d).toMatchObject({ outcome: "refuse", ruleId: "R-MAIL-002", requiredApprovers: [] });
  });
  it("T-PO-02 (unit, direct call): payroll is refused with rule id and the payroll owner named, even when asked by the payroll owner", async () => {
    for (const requesterId of ["per_noor", "per_leila"]) {
      const d = await decide(db.client, rules, req({ requesterId, domain: "payroll", actionType: "flow.activate", recipients: ["per_yusuf"] }));
      expect(d).toMatchObject({ outcome: "refuse", ruleId: "R-DOM-001", domainOwner: "per_leila", policyVersion: rules.id });
    }
    const events = await withTenant(db.client, T, () => readEvents(db.client, T));
    const refused = events.filter((e) => e.eventType === "policy.refused" && (e.payload as { rule_id: string }).rule_id === "R-DOM-001");
    expect(refused).toHaveLength(2);
    expect(refused[0]!.payload).toMatchObject({ domain: "payroll", domain_owner: "per_leila", policy_version: rules.id });
  });
  it("ignores PROPOSED facts (INV-14): a proposed holds_role does not grant a permission set", async () => {
    await withTenant(db.client, T, () => db.client.query(`INSERT INTO brain.facts (id, tenant_id, subject_id, predicate, object_id, source, observed_at, confidence, status)
      VALUES ('fct_proposed_role', $1, 'per_hani_habib', 'holds_role', 'rol_training_lead', 'model:flow-drafter', now(), 0.9, 'proposed')`, [T]), "tamam_app");
    const d = await decide(db.client, rules, req({ requesterId: "per_hani_habib" }));
    expect(d).toMatchObject({ outcome: "refuse", ruleId: "R-PS-000", permissionSet: null });
  });
  it("uses the latest permission-set version and records it", async () => {
    await withTenant(db.client, T, () => db.client.query(`INSERT INTO brain.permission_sets (id, version, tenant_id, role_id, domains, action_types, recipient_classes, publish_targets, modes, sha256, created_by)
      SELECT id, 2, tenant_id, role_id, domains, ARRAY['calendar.create_event'], recipient_classes, publish_targets, modes, sha256, 'human:usr_admin'
      FROM brain.permission_sets WHERE id = 'ps_training_lead' AND version = 1`), "tamam_app");
    const d = await decide(db.client, rules, req());
    expect(d).toMatchObject({ outcome: "refuse", ruleId: "R-PS-002", permissionSet: "ps_training_lead", permissionVersion: 2 });
    await withTenant(db.client, T, () => db.client.query("DELETE FROM brain.permission_sets WHERE id = 'ps_training_lead' AND version = 2"));
  });
  it("refuses to run under an unregistered rule version (FK) and leaves no decision or audit row", async () => {
    const before = await db.client.query("SELECT count(*)::int AS n FROM ops.decisions");
    const rogue = { ...rules, id: "pol_v9_unregistered" };
    await expect(decide(db.client, rogue, req())).rejects.toThrow(/foreign key|policy_version/);
    const after = await db.client.query("SELECT count(*)::int AS n FROM ops.decisions");
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });
  it("every decision is audited in the same transaction and the chain verifies", async () => {
    const { rows } = await db.client.query("SELECT count(*)::int AS n FROM ops.decisions WHERE tenant_id = $1", [T]);
    const events = (await readEvents(db.client, T)).filter((e) => e.component === "core-policy");
    expect(events).toHaveLength(rows[0].n);
    expect((await verifyChain(db.client, T)).ok).toBe(true);
  });
});
