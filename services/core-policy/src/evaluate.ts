/** Pure rule evaluation: no I/O, no clock, no randomness. Same context in, same verdict out (INV-12). */
import type { ActionType, LoadedRules, Outcome, RecipientClass } from "@tamam/policy-rules";

export interface PermissionSet { id: string; version: number; domains: string[]; actionTypes: string[]; recipientClasses: string[] }

/** Everything the engine looks at, already resolved from CONFIRMED brain facts (INV-14). */
export interface PolicyContext {
  actionType: string;
  domain: string;
  recipientClasses: RecipientClass[];
  permissionSet: PermissionSet | null;
}

export interface Verdict { outcome: Outcome; ruleId: string; approvers: string[]; reason: string }

const refuse = (ruleId: string, reason: string): Verdict => ({ outcome: "refuse", ruleId, approvers: [], reason });

export function evaluate(rules: LoadedRules, ctx: PolicyContext): Verdict {
  const t = rules.table;
  // 1. Domains Tamam never automates. Checked first, so no permission set can widen it.
  const domRule = t.refused_domains[ctx.domain];
  if (domRule) return refuse(domRule, `domain ${ctx.domain} is not automated by Tamam`);
  // 2. The requester's permission set (versioned).
  const ps = ctx.permissionSet;
  if (!ps) return refuse("R-PS-000", "requester holds no confirmed role with a permission set");
  if (!ps.domains.includes(ctx.domain)) return refuse("R-PS-001", `domain ${ctx.domain} not in permission_set.domains`);
  if (!ps.actionTypes.includes(ctx.actionType)) return refuse("R-PS-002", `action ${ctx.actionType} not in permission_set.action_types`);
  // Flow activation has no recipients of its own (its steps are checked again at every run, INV-12).
  if (ctx.recipientClasses.length === 0 && ctx.actionType !== "flow.activate") return refuse("R-RCP-000", "no recipients");
  // 3. The most restrictive recipient decides: one external recipient makes the whole request external.
  const cls: RecipientClass = ctx.recipientClasses.includes("external") ? "external" : "internal";
  const rule = t.rules.find((r) => r.action === (ctx.actionType as ActionType) && r.recipient_class === cls);
  if (!rule) return refuse("R-DEFAULT", `no rule for ${ctx.actionType}/${cls} (default deny)`);
  if (rule.outcome === "refuse") return refuse(rule.id, `${ctx.actionType} to ${cls} recipients is refused`);
  if (!ps.recipientClasses.includes(cls)) return refuse("R-PS-003", `recipient class ${cls} not in permission set`);
  return { outcome: rule.outcome, ruleId: rule.id, approvers: rule.approvers, reason: `${rule.id} matched` };
}
