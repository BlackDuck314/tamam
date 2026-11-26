/**
 * Flow definition schema v0 (S1-13; FR-AU-1, FR-AU-4, INV-2, INV-11; solution-architecture §8.1).
 *
 * A CLOSED catalogue: five block kinds (trigger / wait / condition / action / approval), each with a fixed set of
 * values. Anything not in the catalogue, any unknown key, any free-typed recipient is a validation error, never a
 * silent default. Recipients are only ever `trigger.person` (a brain person id from the trigger, INV-2).
 * The version hash is SHA-256(JCS(definition)): that is what a standing approval seals.
 */
import { hashCanonical } from "@tamam/canonical";
import { validateTemplate, type MessageTemplate } from "@tamam/templates";

export const SCHEMA_ID = "tamam.flow/v0" as const;
export const TRIGGERS = ["person.joined", "course.completed"] as const;
export const ACTION_OPS = ["mail.send_template", "notify.owner"] as const;
export const CONDITIONS = ["not_completed"] as const;
export const APPROVERS = ["owner", "manager(owner)"] as const;

export type TriggerBlock = { id: string; kind: "trigger"; on: (typeof TRIGGERS)[number] };
export type WaitBlock = { id: string; kind: "wait"; after: string; days: number };
export type ConditionBlock = { id: string; kind: "condition"; after: string; test: (typeof CONDITIONS)[number] };
export type ActionBlock =
  | { id: string; kind: "action"; after: string; op: "mail.send_template"; template: string; to: "trigger.person"; max_per_person?: 1 }
  | { id: string; kind: "action"; after: string; op: "notify.owner" };
export type ApprovalBlock = { id: string; kind: "approval"; standing: true; approvers: (typeof APPROVERS)[number][] };
export type Block = TriggerBlock | WaitBlock | ConditionBlock | ActionBlock | ApprovalBlock;

export interface FlowDefinition {
  schema: typeof SCHEMA_ID;
  name: string;
  /** Business domain; refused domains (payroll, …) are refused at save, activate and run (FR-PO-2). */
  domain: string;
  /** The course this flow enrols people in; `site` is the only origin a template link may point to. */
  course: { version: string; site: string };
  blocks: Block[];
  templates: Record<string, MessageTemplate>;
  rate_limit: { sends_per_day: number };
}

export class FlowValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(`invalid flow definition: ${problems.join("; ")}`);
    this.name = "FlowValidationError";
  }
}

const ID = /^[a-z][a-z0-9_]{0,31}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const keysOnly = (o: Record<string, unknown>, allowed: string[], where: string, out: string[]) => {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) out.push(`${where}: unknown key '${k}'`);
};

/** Validate an untrusted definition (e.g. from the flow drafter) against the closed catalogue. Returns it typed. */
export function validateDefinition(input: unknown): FlowDefinition {
  const p: string[] = [];
  if (!isObj(input)) throw new FlowValidationError(["definition is not an object"]);
  keysOnly(input, ["schema", "name", "domain", "course", "blocks", "templates", "rate_limit"], "root", p);
  if (input["schema"] !== SCHEMA_ID) p.push(`schema must be ${SCHEMA_ID}`);
  if (typeof input["name"] !== "string" || !input["name"].trim() || input["name"].length > 120) p.push("name must be 1..120 chars");
  if (typeof input["domain"] !== "string" || !/^[a-z_]{1,40}$/.test(input["domain"])) p.push("domain must be a domain id");
  const course = input["course"];
  if (!isObj(course)) p.push("course is required");
  else {
    keysOnly(course, ["version", "site"], "course", p);
    if (typeof course["version"] !== "string" || !/^crs_[a-z0-9_]+$/.test(course["version"])) p.push("course.version must be a brain course id");
    if (typeof course["site"] !== "string" || !/^https:\/\/[a-z0-9.-]+\/$/.test(course["site"])) p.push("course.site must be https://<host>/");
  }
  const rl = input["rate_limit"];
  if (!isObj(rl)) p.push("rate_limit is required");
  else {
    keysOnly(rl, ["sends_per_day"], "rate_limit", p);
    if (!Number.isInteger(rl["sends_per_day"]) || (rl["sends_per_day"] as number) < 1 || (rl["sends_per_day"] as number) > 500) p.push("rate_limit.sends_per_day must be 1..500");
  }
  const templates = input["templates"];
  if (!isObj(templates)) p.push("templates is required");
  else {
    for (const [name, t] of Object.entries(templates)) {
      if (!ID.test(name)) p.push(`template name ${name} invalid`);
      if (!isObj(t)) { p.push(`template ${name} is not an object`); continue; }
      keysOnly(t, ["subject", "body", "vars", "urlPrefix"], `template ${name}`, p);
      try { validateTemplate(t as unknown as MessageTemplate, `template ${name}`); } catch (e) { p.push((e as Error).message); }
      if (t["urlPrefix"] !== undefined && isObj(course) && t["urlPrefix"] !== course["site"]) p.push(`template ${name}: urlPrefix must be the course site`);
    }
  }
  const blocks = input["blocks"];
  const ids = new Set<string>();
  if (!Array.isArray(blocks) || blocks.length === 0 || blocks.length > 50) p.push("blocks must be a list of 1..50 blocks");
  else {
    for (const b of blocks) if (isObj(b) && typeof b["id"] === "string") {
      if (ids.has(b["id"])) p.push(`duplicate block id ${b["id"]}`);
      ids.add(b["id"]);
    }
    let approvals = 0;
    for (const [i, b] of blocks.entries()) {
      const where = `block ${i}`;
      if (!isObj(b)) { p.push(`${where} is not an object`); continue; }
      if (typeof b["id"] !== "string" || !ID.test(b["id"])) p.push(`${where}: id invalid`);
      const after = () => {
        if (typeof b["after"] !== "string" || !ids.has(b["after"]) || b["after"] === b["id"]) p.push(`${where}: 'after' must name another block`);
      };
      switch (b["kind"]) {
        case "trigger":
          keysOnly(b, ["id", "kind", "on"], where, p);
          if (!(TRIGGERS as readonly unknown[]).includes(b["on"])) p.push(`${where}: trigger '${String(b["on"])}' is not in the catalogue`);
          break;
        case "wait":
          keysOnly(b, ["id", "kind", "after", "days"], where, p);
          after();
          if (!Number.isInteger(b["days"]) || (b["days"] as number) < 1 || (b["days"] as number) > 365) p.push(`${where}: days must be 1..365`);
          break;
        case "condition":
          keysOnly(b, ["id", "kind", "after", "test"], where, p);
          after();
          if (!(CONDITIONS as readonly unknown[]).includes(b["test"])) p.push(`${where}: condition '${String(b["test"])}' is not in the catalogue`);
          break;
        case "action":
          after();
          if (b["op"] === "mail.send_template") {
            keysOnly(b, ["id", "kind", "after", "op", "template", "to", "max_per_person"], where, p);
            if (b["to"] !== "trigger.person") p.push(`${where}: recipients can only be trigger.person (INV-2)`);
            if (typeof b["template"] !== "string" || !isObj(templates) || !(b["template"] in templates)) p.push(`${where}: unknown template`);
            if (b["max_per_person"] !== undefined && b["max_per_person"] !== 1) p.push(`${where}: max_per_person can only be 1`);
          } else if (b["op"] === "notify.owner") {
            keysOnly(b, ["id", "kind", "after", "op"], where, p);
          } else p.push(`${where}: action '${String(b["op"])}' is not in the catalogue`);
          break;
        case "approval":
          approvals += 1;
          keysOnly(b, ["id", "kind", "standing", "approvers"], where, p);
          if (b["standing"] !== true) p.push(`${where}: flow approvals are standing approvals`);
          if (!Array.isArray(b["approvers"]) || b["approvers"].length === 0 || !b["approvers"].every((a) => (APPROVERS as readonly unknown[]).includes(a))) {
            p.push(`${where}: approvers must be from ${APPROVERS.join(", ")}`);
          }
          break;
        default:
          p.push(`${where}: kind '${String(b["kind"])}' is not in the catalogue`);
      }
    }
    if (approvals !== 1) p.push("exactly one standing approval block is required");
    if (!blocks.some((b) => isObj(b) && b["kind"] === "trigger")) p.push("at least one trigger is required");
    // Every chain must start at a trigger (no orphan or cyclic chains).
    const byId = new Map(blocks.filter(isObj).map((b) => [b["id"], b]));
    for (const b of blocks.filter(isObj)) {
      if (b["kind"] === "trigger" || b["kind"] === "approval") continue;
      const seen = new Set<unknown>();
      let cur: Record<string, unknown> | undefined = b;
      while (cur && cur["kind"] !== "trigger") {
        if (seen.has(cur["id"])) { p.push(`block ${String(b["id"])}: cyclic chain`); break; }
        seen.add(cur["id"]);
        cur = byId.get(cur["after"]);
      }
      if (!cur && !p.some((x) => x.includes(String(b["id"])))) p.push(`block ${String(b["id"])}: chain does not start at a trigger`);
    }
  }
  if (p.length) throw new FlowValidationError(p);
  return input as unknown as FlowDefinition;
}

/** The version hash the standing approval seals. */
export const definitionHash = (d: FlowDefinition): string => hashCanonical(d).toString("hex");

/** Blocks that run when `id` completes, in definition order. */
export const childrenOf = (d: FlowDefinition, id: string): Exclude<Block, TriggerBlock | ApprovalBlock>[] =>
  d.blocks.filter((b): b is Exclude<Block, TriggerBlock | ApprovalBlock> => "after" in b && b.after === id);

/** The canonical new-joiner flow (D-009): week-1 invite, week-3 reminder if not completed, owner notified on completion. */
export function newJoinerFlow(over: Partial<FlowDefinition> = {}): FlowDefinition {
  const site = over.course?.site ?? "https://course.example.test/";
  return {
    schema: SCHEMA_ID,
    name: "New-joiner AI skills course",
    domain: "training",
    course: { version: "crs_ai_skills_v1", site },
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
      invite: {
        subject: "Welcome, {{first_name}}: your AI skills course",
        body: "Hi {{first_name}},\n\nWelcome to the team. Your short course on AI skills and secure agent design is ready:\n{{link}}\n\nIt takes about 45 minutes.\n\nNoor Haddad, Training lead",
        vars: { first_name: "text", link: "url" }, urlPrefix: site,
      },
      reminder: {
        subject: "Reminder, {{first_name}}: your AI skills course",
        body: "Hi {{first_name}},\n\nA friendly reminder to finish your AI skills course:\n{{link}}\n\nNoor Haddad, Training lead",
        vars: { first_name: "text", link: "url" }, urlPrefix: site,
      },
    },
    rate_limit: { sends_per_day: 50 },
    ...over,
  };
}
