/**
 * @tamam/core-policy — deterministic policy engine v0 (S1-02; FR-SC-3, FR-SC-12, FR-PO-1/2, FR-EM-5, INV-12, INV-14).
 * No LLM client may be imported here (.dependency-cruiser.cjs `inv4-no-llm-client-in-safety-core`).
 *
 * `decide()` runs as the `tamam_policy` DB role, which can read only `brain.v_confirmed_facts` and
 * `brain.v_permission_sets`, so proposed facts are invisible to it. In ONE transaction it writes the decision
 * (with the policy version and the permission-set version) and its audit event.
 */
import { randomBytes } from "node:crypto";
import { append, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import type { LoadedRules, Outcome, RecipientClass } from "@tamam/policy-rules";
import type pg from "pg";
import { evaluate, type PermissionSet, type PolicyContext } from "./evaluate.js";

export * from "./evaluate.js";
export const COMPONENT = "core-policy" as const;
export const POLICY_ROLE = "tamam_policy";

export interface PolicyRequest {
  tenantId: string;
  correlationId: string;
  actionType: string;
  /** Brain person id of the requester (the loop owner). */
  requesterId: string;
  /** Business domain of the request, e.g. `training`, `payroll` (set from structured data by the api). */
  domain: string;
  /** Recipient ids (INV-2). Anything that is not a confirmed tenant person with an email is external. */
  recipients: string[];
  flowVersionId?: string;
  env: AuditEnv;
  sim?: boolean;
}

export interface Decision {
  id: string;
  outcome: Outcome;
  ruleId: string;
  /** Resolved approver person ids (empty on refusal). */
  requiredApprovers: string[];
  policyVersion: string;
  permissionSet: string | null;
  permissionVersion: number | null;
  reason: string;
  /** On a domain refusal: who owns that domain (from the brain), for the RefusalNotice. */
  domainOwner: string | null;
}

/** Record a rule-table version (admin path, run by a privileged role at deploy). Idempotent. */
export async function registerPolicyVersion(client: pg.ClientBase, rules: LoadedRules, activatedBy: string): Promise<void> {
  await client.query(
    `INSERT INTO ops.policy_versions (id, sha256, yaml, activated_by) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
    [rules.id, Buffer.from(rules.sha256, "hex"), rules.yaml, activatedBy],
  );
}

type Q = Pick<pg.ClientBase, "query">;
interface FactRow { subject_id: string; object_id: string | null }

async function confirmed(c: Q, predicate: string, subject: string | null, object: string | null): Promise<FactRow[]> {
  const { rows } = await c.query<FactRow>(
    `SELECT subject_id, object_id FROM brain.v_confirmed_facts
      WHERE predicate = $1 AND ($2::text IS NULL OR subject_id = $2) AND ($3::text IS NULL OR object_id = $3) ORDER BY id`,
    [predicate, subject, object],
  );
  return rows;
}

async function permissionSetFor(c: Q, requesterId: string, domain: string): Promise<PermissionSet | null> {
  const roles = (await confirmed(c, "holds_role", requesterId, null)).map((r) => r.object_id).filter((r): r is string => !!r);
  if (roles.length === 0) return null;
  const { rows } = await c.query<{ id: string; version: number; domains: string[]; action_types: string[]; recipient_classes: string[] }>(
    `SELECT DISTINCT ON (id) id, version, domains, action_types, recipient_classes FROM brain.v_permission_sets
      WHERE role_id = ANY($1) ORDER BY id, version DESC`,
    [roles],
  );
  const sets = rows.map((r) => ({ id: r.id, version: r.version, domains: r.domains, actionTypes: r.action_types, recipientClasses: r.recipient_classes }));
  // Prefer the set covering the requested domain; else the first by id (deterministic) so the refusal records it.
  return sets.find((s) => s.domains.includes(domain)) ?? sets[0] ?? null;
}

async function classify(c: Q, recipients: string[]): Promise<RecipientClass[]> {
  if (recipients.length === 0) return [];
  const { rows } = await c.query<{ subject_id: string }>(
    `SELECT DISTINCT subject_id FROM brain.v_confirmed_facts WHERE predicate = 'email' AND subject_id = ANY($1)`, [recipients]);
  const internal = new Set(rows.map((r) => r.subject_id));
  return recipients.map((r) => (internal.has(r) ? "internal" : "external"));
}

async function resolveApprovers(c: Q, exprs: string[], requesterId: string): Promise<string[] | null> {
  const out: string[] = [];
  for (const e of exprs) {
    let who: string | undefined;
    if (e === "owner") who = requesterId;
    else if (e === "manager(owner)") who = (await confirmed(c, "manager_of", null, requesterId))[0]?.subject_id;
    else {
      const role = /^role\((.+)\)$/.exec(e)?.[1];
      if (role) who = (await confirmed(c, "holds_role", null, role))[0]?.subject_id;
    }
    if (!who) return null;
    if (!out.includes(who)) out.push(who);
  }
  return out;
}

const newId = () => `dec_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;

/** Decide a request and persist the decision and its audit event atomically. A refusal is a decision, not an error. */
export async function decide(client: pg.ClientBase, rules: LoadedRules, req: PolicyRequest): Promise<Decision> {
  return withTenant(client, req.tenantId, async () => {
    const permissionSet = await permissionSetFor(client, req.requesterId, req.domain);
    const ctx: PolicyContext = { actionType: req.actionType, domain: req.domain, recipientClasses: await classify(client, req.recipients), permissionSet };
    let v = evaluate(rules, ctx);
    let approvers: string[] = [];
    if (v.outcome !== "refuse") {
      const resolved = await resolveApprovers(client, v.approvers, req.requesterId);
      if (resolved) approvers = resolved;
      else v = { outcome: "refuse", ruleId: "R-APV-001", approvers: [], reason: "a required approver has no confirmed holder" };
    }
    const ownerRole = rules.table.refused_domains[req.domain] === v.ruleId ? rules.table.domain_owner_roles[req.domain] : undefined;
    const domainOwner = ownerRole ? (await confirmed(client, "holds_role", null, ownerRole))[0]?.subject_id ?? null : null;
    const d: Decision = {
      id: newId(), outcome: v.outcome, ruleId: v.ruleId, requiredApprovers: approvers, policyVersion: rules.id,
      permissionSet: permissionSet?.id ?? null, permissionVersion: permissionSet?.version ?? null, reason: v.reason, domainOwner,
    };
    const request = { actionType: req.actionType, requesterId: req.requesterId, domain: req.domain, recipients: req.recipients, recipientClasses: ctx.recipientClasses };
    await client.query(
      `INSERT INTO ops.decisions (id, tenant_id, correlation_id, action_type, request, outcome, rule_id, required_approvers,
         policy_version, permission_set, permission_version, flow_version_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [d.id, req.tenantId, req.correlationId, req.actionType, JSON.stringify(request), d.outcome, d.ruleId, d.requiredApprovers,
        d.policyVersion, d.permissionSet, d.permissionVersion, req.flowVersionId ?? null],
    );
    await append(client, {
      tenantId: req.tenantId, component: COMPONENT, eventType: d.outcome === "refuse" ? "policy.refused" : "policy.decided",
      actorIdentity: "svc:core-policy", env: req.env, sim: req.sim ?? false,
      correlation: { thr: req.correlationId, dec: d.id },
      payload: {
        decision: d.id, outcome: d.outcome, rule_id: d.ruleId, required_approvers: d.requiredApprovers, action_type: req.actionType,
        domain: req.domain, policy_version: d.policyVersion, permission_set: d.permissionSet, permission_version: d.permissionVersion,
        domain_owner: d.domainOwner,
      },
    });
    return d;
  }, POLICY_ROLE);
}
