/**
 * @tamam/policy-rules — the policy rule table as data (FR-SC-3, INV-12).
 * Strict loader: anything not understood is an error, never a silent allow.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "@tamam/canonical";
import { parse } from "yaml";

export const ACTIONS = ["mail.send", "mail.send_template", "calendar.create_event", "flow.activate"] as const;
export type ActionType = (typeof ACTIONS)[number];
export const OUTCOMES = ["allow_with_owner_approval", "needs_approvals", "refuse"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export type RecipientClass = "internal" | "external";
/** `owner`, `manager(owner)` or `role(<role id>)`. */
export type ApproverExpr = string;

export interface Rule { id: string; action: ActionType; recipient_class: RecipientClass; outcome: Outcome; approvers: ApproverExpr[] }
export interface RuleTable { version: number; refused_domains: Record<string, string>; domain_owner_roles: Record<string, string>; rules: Rule[] }
export interface LoadedRules { id: string; sha256: string; yaml: string; table: RuleTable }

export const RULES_V1 = fileURLToPath(new URL("../rules/v1.yaml", import.meta.url));
const APPROVER = /^(owner|manager\(owner\)|role\(rol_[a-z0-9_]+\))$/;
const RULE_ID = /^R-[A-Z]+-\d{3}$/;

function fail(msg: string): never {
  throw new Error(`policy rules: ${msg}`);
}

function onlyKeys(o: object, allowed: string[], where: string): void {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) fail(`unknown key '${k}' in ${where}`);
}

export function parseRules(yamlText: string): LoadedRules {
  const doc = parse(yamlText) as unknown;
  if (!doc || typeof doc !== "object") fail("document is not a mapping");
  const d = doc as Record<string, unknown>;
  onlyKeys(d, ["version", "refused_domains", "domain_owner_roles", "rules"], "root");
  if (!Number.isInteger(d["version"])) fail("version must be an integer");
  const refused = d["refused_domains"];
  if (!refused || typeof refused !== "object" || Array.isArray(refused)) fail("refused_domains must be a mapping");
  for (const [dom, id] of Object.entries(refused)) {
    if (!/^[a-z_]+$/.test(dom) || typeof id !== "string" || !RULE_ID.test(id)) fail(`bad refused domain ${dom}`);
  }
  const owners = d["domain_owner_roles"] ?? {};
  if (typeof owners !== "object" || Array.isArray(owners)) fail("domain_owner_roles must be a mapping");
  for (const [dom, role] of Object.entries(owners)) if (!/^[a-z_]+$/.test(dom) || typeof role !== "string" || !/^rol_[a-z0-9_]+$/.test(role)) fail(`bad domain owner ${dom}`);
  if (!Array.isArray(d["rules"]) || d["rules"].length === 0) fail("rules must be a non-empty list");
  const seen = new Set<string>();
  const rules = (d["rules"] as unknown[]).map((raw, i): Rule => {
    if (!raw || typeof raw !== "object") fail(`rule ${i} is not a mapping`);
    const r = raw as Record<string, unknown>;
    onlyKeys(r, ["id", "action", "recipient_class", "outcome", "approvers"], `rule ${i}`);
    const id = r["id"];
    if (typeof id !== "string" || !RULE_ID.test(id)) fail(`rule ${i}: bad id`);
    if (seen.has(id)) fail(`duplicate rule id ${id}`);
    seen.add(id);
    if (!ACTIONS.includes(r["action"] as ActionType)) fail(`${id}: unknown action ${String(r["action"])}`);
    if (r["recipient_class"] !== "internal" && r["recipient_class"] !== "external") fail(`${id}: bad recipient_class`);
    if (!OUTCOMES.includes(r["outcome"] as Outcome)) fail(`${id}: unknown outcome`);
    const approvers = (r["approvers"] ?? []) as unknown;
    if (!Array.isArray(approvers) || approvers.some((a) => typeof a !== "string" || !APPROVER.test(a))) fail(`${id}: bad approvers`);
    if (r["outcome"] === "refuse" && approvers.length) fail(`${id}: a refusal has no approvers`);
    if (r["outcome"] !== "refuse" && !approvers.includes("owner")) fail(`${id}: the owner always approves (FR-SC-4)`);
    if (r["outcome"] === "allow_with_owner_approval" && approvers.length !== 1) fail(`${id}: owner-only rule lists other approvers`);
    return { id, action: r["action"] as ActionType, recipient_class: r["recipient_class"], outcome: r["outcome"] as Outcome, approvers: approvers as string[] };
  });
  for (const id of Object.values(refused as Record<string, string>)) if (seen.has(id)) fail(`duplicate rule id ${id}`);
  const sha256 = sha256Hex(yamlText);
  const table: RuleTable = { version: d["version"] as number, refused_domains: refused as Record<string, string>, domain_owner_roles: owners as Record<string, string>, rules };
  return { id: `pol_v${table.version}_${sha256.slice(0, 12)}`, sha256, yaml: yamlText, table };
}

export function loadRules(path = RULES_V1): LoadedRules {
  return parseRules(readFileSync(path, "utf8"));
}
