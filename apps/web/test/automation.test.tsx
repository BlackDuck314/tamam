/**
 * S1-14 automation designer units: the canvas layout draws exactly the definition's blocks with their brain
 * resolutions, drag → reorder follows the schema, the palette shows only permitted blocks, activation renders through
 * the FIXED frame bound to the version hash, a refusal renders the fixed FxPolicyNotice with rule id + owner, and the
 * client never sends a recipient.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DryRunPanel, Inspector, Palette, activationRecord } from "../src/automation/AutomationMode.js";
import { HttpFlowApi, type Activation, type FlowDefinition, type PaletteItem, type VersionView } from "../src/automation/flowApi.js";
import { ghostNode, layout, reorderFromDrop } from "../src/automation/layout.js";
import { FxApprovalFrame, FxPolicyNotice } from "../src/registry/controls/index.js";

const site = "https://course.example.test/";
const def: FlowDefinition = {
  schema: "tamam.flow/v0", name: "New-joiner AI course enrolment", domain: "training", course: { version: "crs_secure_agents", site },
  blocks: [
    { id: "t1", kind: "trigger", on: "person.joined" },
    { id: "a1", kind: "action", after: "t1", op: "mail.send_template", template: "invite", to: "trigger.person" },
    { id: "w1", kind: "wait", after: "a1", days: 21 },
    { id: "c1", kind: "condition", after: "w1", test: "not_completed" },
    { id: "a2", kind: "action", after: "c1", op: "mail.send_template", template: "reminder", to: "trigger.person", max_per_person: 1 },
    { id: "t2", kind: "trigger", on: "course.completed" },
    { id: "a3", kind: "action", after: "t2", op: "notify.owner" },
    { id: "ap", kind: "approval", standing: true, approvers: ["owner", "manager(owner)"] },
  ],
  templates: {
    invite: { subject: "Welcome, {{first_name}}", body: "Hi {{first_name}} {{link}}", vars: { first_name: "text", link: "url" }, urlPrefix: site },
    reminder: { subject: "Reminder, {{first_name}}", body: "Hi {{first_name}} {{link}}", vars: { first_name: "text", link: "url" }, urlPrefix: site },
  },
  rate_limit: { sends_per_day: 50 },
};
const res = { t1: '"new joiners" → new joiners: directory start date reached (now: Hadi, Mira, Yusuf)', a3: '"me" → Noor Haddad (flow owner)', ap: "owner → Noor Haddad · manager(owner) → Karim Mansour" };
const version: VersionView = { flowId: "flw_x", versionId: "flv_x_v1", version: 1, state: "draft", sha256: "cd".repeat(32), definition: def, resolutions: res, approvalId: null };

describe("canvas layout (brain resolution on every block)", () => {
  it("draws every block once, lanes per trigger chain + the approval lane, edges along 'after'", () => {
    const { nodes, edges } = layout(def, res);
    expect(nodes.map((n) => n.id).sort()).toEqual(def.blocks.map((b) => b.id).sort());
    expect(new Set(nodes.map((n) => n.data.lane))).toEqual(new Set(["Enrol", "Complete", "Activation"]));
    expect(edges.map((e) => e.id)).toEqual(["t1->a1", "a1->w1", "w1->c1", "c1->a2", "t2->a3"]);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    expect(byId.get("t1")!.data).toMatchObject({ title: "Trigger: new joiner", resolution: res.t1 });
    expect(byId.get("w1")!.data.title).toBe("Wait 21 days");
    expect(byId.get("a2")!.data).toMatchObject({ title: "Send reminder", sub: expect.stringContaining("max 1 per joiner") });
    expect(byId.get("a3")!.data.resolution).toContain("Noor Haddad");
    expect(byId.get("ap")!.data.resolution).toContain("Karim Mansour");
    expect(byId.get("a1")!.position.x).toBeLessThan(byId.get("w1")!.position.x);
  });
  it("a refused request is a ghost below the flow, never part of it", () => {
    const g = ghostNode("Set up payroll record", "payroll", layout(def, res).nodes);
    expect(g.data).toMatchObject({ tone: "ghost", sub: "not drawn: domain payroll, not in your palette" });
  });
  it("drag → reorder only where the schema allows", () => {
    const { nodes } = layout(def, res);
    const x = (id: string) => nodes.find((n) => n.id === id)!.position.x;
    expect(reorderFromDrop(def, nodes, "w1", x("a1") - 10)).toEqual({ op: "move", block: "w1", dir: "up" });
    expect(reorderFromDrop(def, nodes, "w1", x("c1") + 10)).toEqual({ op: "move", block: "w1", dir: "down" });
    expect(reorderFromDrop(def, nodes, "w1", x("w1") + 5)).toBeNull();
    expect(reorderFromDrop(def, nodes, "t1", -500)).toBeNull();
    expect(reorderFromDrop(def, nodes, "ap", -500)).toBeNull();
  });
});

describe("palette, inspector, dry run", () => {
  const items: PaletteItem[] = [
    { id: "trigger.person_joined", label: "Person joins", kind: "trigger", domain: "training", needs: null, inCatalogue: true, hint: "" },
    { id: "wait.days", label: "Wait", kind: "wait", domain: "any", needs: null, inCatalogue: true, hint: "" },
    { id: "action.mail_template", label: "Send templated email", kind: "action", domain: "training", needs: "mail.send_template", inCatalogue: true, hint: "" },
  ];
  it("shows exactly the server's (permission-filtered) items and says other domains are not shown", () => {
    const html = renderToStaticMarkup(<Palette items={items} role="training-lead" canAdd onAdd={() => undefined} />);
    expect(html).toContain("Allowed for training-lead");
    expect(html.match(/data-palette-id="/g)).toHaveLength(3);
    expect(html).not.toMatch(/payroll record|bank details/i);
    expect(html).toContain("Other domains (payroll, finance, IT) are not shown.");
  });
  it("the wait inspector edits days (saved as a new version); the mail inspector cannot edit recipients", () => {
    const wait = renderToStaticMarkup(<Inspector block={def.blocks[2]!} version={version} busy={false} onEdit={() => undefined} onClose={() => undefined} />);
    expect(wait).toContain('aria-label="Wait days"');
    expect(wait).toContain("Save as new version");
    const mail = renderToStaticMarkup(<Inspector block={def.blocks[1]!} version={version} busy={false} onEdit={() => undefined} onClose={() => undefined} />);
    expect(mail).toContain("Recipients cannot be edited");
    expect(mail).not.toMatch(/aria-label="(To|Recipients?)"/);
  });
  it("dry run lists each would-be message with its recipient and says no external sends", () => {
    const html = renderToStaticMarkup(<DryRunPanel dry={{ joiners: [{ id: "per_yusuf", name: "Yusuf Rahman" }], messages: [{ personId: "per_yusuf", step: "a1", to: "yusuf.rahman@example.test", subject: "Welcome, Yusuf" }] as never }} />);
    expect(html).toContain("no external sends");
    expect(html).toContain("yusuf.rahman@example.test");
  });
});

describe("activation through the FIXED frame; refusal through the fixed notice (INV-9)", () => {
  const act: Activation = {
    approvalId: "apv_flow1", state: "pending", contentSha256: "ef".repeat(32), versionId: "flv_x_v2", version: 2, flowName: "New-joiner AI course enrolment", ruleId: "R-FLOW-001",
    approvers: [{ id: "per_noor", name: "Noor Haddad", status: "pending" }, { id: "per_karim", name: "Karim Mansour", status: "pending" }], expiresAt: "2027-12-01T00:00:00Z",
    triggers: ["person.joined", "course.completed"], templates: ["Welcome, {{first_name}}"], recipientClass: "internal", versionState: "pending_activation", registrationVerified: false,
  };
  it("shows the version hash, both approvers and the Activate verb, bound to the apv record", () => {
    const html = renderToStaticMarkup(<FxApprovalFrame record={activationRecord(act)} brakes={{ held: false }} onApprove={() => undefined} testId="fx-activate" />);
    for (const s of ['data-approval-id="apv_flow1"', `data-hash="${"ef".repeat(32)}"`, "Activate", "R-FLOW-001", "Noor Haddad (you)", "Karim Mansour (one-tap link)", "v2 · flv_x_v2", 'data-registry="controls"']) expect(html).toContain(s);
  });
  it("FxPolicyNotice names the rule and the domain owner and is a fixed control", () => {
    const html = renderToStaticMarkup(<FxPolicyNotice domain="payroll" ruleId="R-DOM-001" yourDomains="training" owner="Leila Farouk, Payroll Manager" auditId="policy.refused · dec_1" />);
    for (const s of ["Payroll actions are outside your automation permissions (domain training)", "Leila Farouk, Payroll Manager", "R-DOM-001", "policy.refused", 'data-registry="controls"']) expect(html).toContain(s);
  });
  it("the automation CSS never uses the reserved gold tokens", () => {
    const css = readFileSync(join(import.meta.dirname, "../src/styles/shell.css"), "utf8");
    const auto = css.slice(css.indexOf("/* Automation designer"));
    expect(auto).not.toMatch(/--done|--fx-border/);
  });
});

describe("HttpFlowApi (same origin, no recipients)", () => {
  it("chat sends words only; edits are structured; a 422 refusal is returned, not thrown", async () => {
    const calls: { url: string; body: string | undefined }[] = [];
    const f = vi.fn(async (url: string, init?: { body?: string }) => {
      calls.push({ url, body: init?.body });
      return new Response(JSON.stringify({ refused: true, ruleId: "R-DOM-001" }), { status: 422 });
    });
    vi.stubGlobal("fetch", f);
    const api = new HttpFlowApi();
    expect(await api.draft("set up payroll")).toMatchObject({ refused: true });
    await api.edit("flv_a_v1", { op: "set_wait", block: "w1", days: 18 }).catch(() => undefined);
    expect(calls.map((c) => c.url)).toEqual(["/api/v1/flows/draft", "/api/v1/flows/versions/flv_a_v1/edit"]);
    expect(JSON.parse(calls[0]!.body!)).toEqual({ text: "set up payroll" });
    vi.unstubAllGlobals();
  });
});
