/**
 * Roles from permission sets (S1-08; FR-BR-7, §13). A signed-in identity maps to a person through a CONFIRMED brain
 * email fact; their app roles are derived from the roles they hold (confirmed `holds_role`), those roles' versioned
 * permission sets, and whom they manage. Nothing here is taken from the identity token beyond the email.
 */
import type { Brain, PermissionSet } from "@tamam/brain";
import type { Identity } from "./auth.js";

export const APP_ROLES = ["loop_owner", "approver", "it_admin", "auditor", "judge"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export interface User {
  tenantId: string;
  personId: string;
  displayName: string;
  email: string;
  authMethod: Identity["method"];
  /** Brain role entities held (e.g. rol_training_lead). */
  roles: string[];
  appRoles: AppRole[];
  permissionSets: { id: string; version: number }[];
  /** Union over held permission sets; the policy engine re-checks per action (authoritative). */
  modes: string[];
  actionTypes: string[];
  domains: string[];
}

/** Role ids with a fixed app meaning (deployment data; extendable). */
export const ROLE_GRANTS: Record<string, AppRole> = { rol_it_admin: "it_admin", rol_auditor: "auditor", rol_judge: "judge" };

const union = (sets: PermissionSet[], k: "modes" | "actionTypes" | "domains") => [...new Set(sets.flatMap((s) => s[k]))].sort();

/** Returns null when the identity is not a confirmed person of this tenant (sign-in refused). */
export async function resolveUser(brain: Brain, tenantId: string, id: Identity): Promise<User | null> {
  const person = await brain.personByEmail(tenantId, id.email);
  if (!person || person.kind !== "person") return null;
  const { roles, manages } = await brain.rolesOf(tenantId, person.id);
  const sets = (await Promise.all(roles.map((r) => brain.permissions(tenantId, r)))).flat();
  const app = new Set<AppRole>();
  if (sets.some((s) => s.modes.length > 0 && s.actionTypes.length > 0)) app.add("loop_owner");
  if (manages.length > 0) app.add("approver");
  for (const r of roles) if (ROLE_GRANTS[r]) app.add(ROLE_GRANTS[r]);
  return {
    tenantId, personId: person.id, displayName: person.displayName, email: id.email, authMethod: id.method, roles,
    appRoles: APP_ROLES.filter((r) => app.has(r)), permissionSets: sets.map((s) => ({ id: s.id, version: s.version })),
    modes: union(sets, "modes"), actionTypes: union(sets, "actionTypes"), domains: union(sets, "domains"),
  };
}

/**
 * Per-endpoint role check (UX-independent enforcement point #2 in §13; policy is #3).
 * `any` = any signed-in person with at least one app role (joiners have no app access).
 */
export const ENDPOINT_ROLES: Record<string, AppRole[] | "any" | "signed_in"> = {
  "GET /v1/me": "any",
  /** S1-10: the resident Tam (stream, turns, next-step focus, interrupt). Any person with app access. */
  "GET /v1/tam/stream": "any",
  "POST /v1/tam/messages": "any",
  "POST /v1/tam/focus": "any",
  "POST /v1/tam/interrupt": "any",
  /** S1-25: Email mode (composer) routes; the policy engine re-checks every action. */
  "ANY /composer/*": ["loop_owner"],
  "POST /v1/actions": ["loop_owner"],
  "POST /v1/flows": ["loop_owner"],
  /** S1-14: automation designer routes; the policy engine re-checks at save, activate and run. */
  "ANY /v1/flows/*": ["loop_owner"],
  /** E7: research desk routes (internal desk state only; no external effect). */
  "ANY /v1/research/*": ["loop_owner"],
  "ANY /v1/deck/*": ["loop_owner"],
  "POST /v1/brakes": ["it_admin"],
  "GET /v1/audit": ["auditor", "it_admin"],
  /** Approval links: any signed-in person; the link itself is bound to one approver (`sub`). */
  "GET /a/:token": "signed_in",
  "POST /a/:token": "signed_in",
};

export function authorise(user: User, endpoint: string): boolean {
  const rule = ENDPOINT_ROLES[endpoint];
  if (!rule) return false; // default deny
  if (rule === "signed_in") return true;
  if (rule === "any") return user.appRoles.length > 0;
  return rule.some((r) => user.appRoles.includes(r));
}
