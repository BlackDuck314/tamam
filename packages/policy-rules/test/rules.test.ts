import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadRules, parseRules, RULES_V1 } from "../src/index.js";

const text = readFileSync(RULES_V1, "utf8");

describe("rule table v1", () => {
  it("loads, and covers the four S1-02 action types for both recipient classes", () => {
    const r = loadRules();
    expect(r.id).toMatch(/^pol_v1_[0-9a-f]{12}$/);
    const keys = r.table.rules.map((x) => `${x.action}/${x.recipient_class}`).sort();
    expect(keys).toEqual(["calendar.create_event/external", "calendar.create_event/internal", "flow.activate/external", "flow.activate/internal",
      "mail.send/external", "mail.send/internal", "mail.send_template/external", "mail.send_template/internal"]);
    expect(r.table.rules.filter((x) => x.recipient_class === "external").every((x) => x.outcome === "refuse")).toBe(true);
    expect(r.table.refused_domains["payroll"]).toBe("R-DOM-001");
  });
  it("version id follows the bytes: any edit is a new policy version", () => {
    expect(parseRules(text).id).toBe(loadRules().id);
    expect(parseRules(`${text}\n# comment\n`).id).not.toBe(loadRules().id);
  });
  it.each([
    ["unknown root key", text.replace("version: 1", "version: 1\nallow_everything: true")],
    ["unknown action", text.replace("action: mail.send\n", "action: payroll.run\n")],
    ["unknown outcome", text.replace("outcome: refuse", "outcome: allow")],
    ["free-text approver", text.replace("[owner, manager(owner)]", "[owner, anyone the model suggests]")],
    ["refusal with approvers", text.replace(/outcome: refuse\n/, "outcome: refuse\n    approvers: [owner]\n")],
    ["approval without the owner", text.replace("[owner, manager(owner)]", "[manager(owner)]")],
    ["duplicate id", text.replace("R-MAIL-002", "R-MAIL-001")],
  ])("rejects %s", (_n, bad) => {
    expect(() => parseRules(bad)).toThrow(/policy rules/);
  });
});
