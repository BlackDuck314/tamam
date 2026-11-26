import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadRules } from "@tamam/policy-rules";
import { evaluate, type PolicyContext } from "../src/evaluate.js";

const rules = loadRules();
const training = { id: "ps_training_lead", version: 1, domains: ["training"], actionTypes: ["mail.send", "mail.send_template", "calendar.create_event", "flow.activate"], recipientClasses: ["internal"] };
const ctx = (over: Partial<PolicyContext> = {}): PolicyContext => ({ actionType: "mail.send", domain: "training", recipientClasses: ["internal"], permissionSet: training, ...over });

describe("evaluate (pure)", () => {
  it.each([
    ["mail.send", "allow_with_owner_approval", "R-MAIL-001", ["owner"]],
    ["mail.send_template", "allow_with_owner_approval", "R-TMPL-001", ["owner"]],
    ["calendar.create_event", "allow_with_owner_approval", "R-CAL-001", ["owner"]],
    ["flow.activate", "needs_approvals", "R-FLOW-001", ["owner", "manager(owner)"]],
  ])("%s to internal recipients → %s (%s)", (actionType, outcome, ruleId, approvers) => {
    expect(evaluate(rules, ctx({ actionType }))).toMatchObject({ outcome, ruleId, approvers });
  });
  it.each([["mail.send", "R-MAIL-002"], ["mail.send_template", "R-TMPL-002"], ["calendar.create_event", "R-CAL-002"], ["flow.activate", "R-FLOW-002"]])(
    "%s with one external recipient among internals is refused (%s)", (actionType, ruleId) => {
      expect(evaluate(rules, ctx({ actionType, recipientClasses: ["internal", "external"] }))).toMatchObject({ outcome: "refuse", ruleId, approvers: [] });
    });
  it("payroll is refused by its domain rule before any permission set is consulted (even one that grants payroll)", () => {
    const payrollSet = { ...training, id: "ps_payroll_owner", domains: ["payroll"] };
    for (const ps of [training, payrollSet, null]) {
      expect(evaluate(rules, ctx({ domain: "payroll", permissionSet: ps }))).toMatchObject({ outcome: "refuse", ruleId: "R-DOM-001" });
    }
    expect(evaluate(rules, ctx({ domain: "access_rights" })).ruleId).toBe("R-DOM-004");
  });
  it("permission set limits domain, action and recipient class; no set → refuse", () => {
    expect(evaluate(rules, ctx({ permissionSet: null })).ruleId).toBe("R-PS-000");
    expect(evaluate(rules, ctx({ domain: "sales" })).ruleId).toBe("R-PS-001");
    expect(evaluate(rules, ctx({ permissionSet: { ...training, actionTypes: ["mail.send"] }, actionType: "flow.activate" })).ruleId).toBe("R-PS-002");
    expect(evaluate(rules, ctx({ recipientClasses: [] })).ruleId).toBe("R-RCP-000");
  });
  it("is deterministic", () => {
    const a = evaluate(rules, ctx());
    for (let i = 0; i < 50; i++) expect(evaluate(rules, ctx())).toEqual(a);
  });
  it("INV-4: the policy sources import no model client and nothing that reaches one", () => {
    for (const f of ["index.ts", "evaluate.ts"]) {
      const src = readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
      for (const m of src.matchAll(/from "([^"]+)"/g)) expect(m[1]).toMatch(/^(node:crypto|@tamam\/(audit|db|policy-rules)|pg|\.\/evaluate\.js)$/);
    }
  });
});
