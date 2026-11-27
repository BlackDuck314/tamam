/**
 * Automation designer service (S1-14; FR-AU-1..5, FR-PO-3, INV-2/9/11/12). Chat → plan (gateway drafter) → brain
 * resolution → closed-catalogue definition → saved as a DRAFT version. Edits save new versions. Dry run and
 * activation reuse the S1-13 flow runtime: activation is a policy decision + a STANDING approval over the exact
 * version hash (owner + manager), signed through the fixed control / signed link, then bound and verified.
 * Refused domains (payroll…) are refused by the policy engine before anything is drawn or stored.
 */
import { randomBytes } from "node:crypto";
import { append, type AuditEnv } from "@tamam/audit";
import { signoff, ApprovalError } from "@tamam/core-approval";
import { decide } from "@tamam/core-policy";
import { withTenant } from "@tamam/db";
import { FlowRefused, FlowStateError, FlowValidationError, definitionHash, validateDefinition, type DryRunMessage, type FlowDefinition, type FlowRuntime } from "@tamam/flow-runtime";
import type { LoadedRules } from "@tamam/policy-rules";
import type pg from "pg";
import { CompileError, compilePlan, resolutionsFor, type BrainPort, type Resolutions } from "./compile.js";
import type { PlanDrafter } from "./drafter.js";
import { applyEdit, type Edit } from "./edit.js";
import { paletteFor, type PaletteItem } from "./palette.js";

export const COMPONENT = "flow-designer" as const;

export interface DesignerUser { personId: string; displayName: string; domains: string[]; actionTypes: string[] }

export interface Refusal {
  refused: true; ruleId: string; reason: string; domain: string; decisionId: string | null;
  domainOwner: { id: string; name: string; title: string } | null; auditEvent: "policy.refused";
}
export interface VersionView {
  flowId: string; versionId: string; version: number; state: string; sha256: string; definition: FlowDefinition;
  resolutions: Resolutions; approvalId: string | null;
}
export interface DraftResult { refused?: undefined; needsHuman?: undefined; version: VersionView; notices: string[]; unsupported: string[] }
export interface NeedsHuman { needsHuman: true; errors: string[]; notices: string[] }
export interface ActivationView {
  approvalId: string; state: string; contentSha256: string; versionId: string; version: number; flowName: string;
  ruleId: string; approvers: { id: string; name: string; status: "pending" | "approved" }[]; expiresAt: string;
  triggers: string[]; templates: string[]; recipientClass: string;
  /** The bound version's state, and whether the Verifier read back its registration (this process). */
  versionState: string; registrationVerified: boolean;
  /** Sandbox only: the signed approval links that went to the other approvers (Karim's inbox in the judge console). */
  simLinks?: { approverId: string; token: string }[];
}

export interface DesignerDeps {
  /** One connection for policy / approval / reads (serialised). */
  client: pg.ClientBase;
  tenantId: string;
  runtime: FlowRuntime;
  brain: BrainPort;
  drafter: PlanDrafter;
  rules: LoadedRules;
  env: AuditEnv;
  sim: boolean;
  courseSite: string;
  today?: string;
  /** Sends the activation approval link to each other approver (api signed links); returns the token in sim only. */
  notifyApprover?: (approvalId: string, approverId: string) => Promise<{ token?: string }>;
  now?: () => Date;
}

export class DesignerError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "DesignerError";
  }
}

const ADDRESS_G = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const ACTIVATE = /\b(activate|switch (it )?on|turn (it )?on|go live|i approve|approved by me|seal it|enable it now)\b/i;
const rid = (p: string) => `${p}_${randomBytes(8).toString("hex")}`;

export function createDesigner(d: DesignerDeps) {
  const c = d.client;
  const now = () => (d.now ? d.now() : new Date());
  let chain: Promise<unknown> = Promise.resolve();
  const verifiedVersions = new Set<string>();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const n = chain.then(fn); chain = n.catch(() => undefined); return n; };
  const audit = (eventType: string, actor: string, payload: Record<string, unknown>, correlation: Record<string, string>) =>
    withTenant(c, d.tenantId, () => append(c, { tenantId: d.tenantId, component: COMPONENT, eventType, actorIdentity: actor, env: d.env, sim: d.sim, correlation, payload: payload as never, ts: now() }), "tamam_app");
  const ctxFor = (u: DesignerUser, courseId?: string) => ({ tenantId: d.tenantId, ownerId: u.personId, courseSite: d.courseSite, ...(d.today ? { today: d.today } : {}), ...(courseId ? { courseId } : {}) });

  /** Domains a request names, from the policy table (refused domains) and the brain's roles' permission sets. */
  async function domainsNamed(text: string): Promise<string[]> {
    const t = text.toLowerCase();
    const known = new Set<string>(Object.keys(d.rules.table.refused_domains));
    for (const r of await d.brain.search(d.tenantId, { kind: "role", limit: 100 })) for (const p of await d.brain.permissions(d.tenantId, r.id)) for (const x of p.domains) known.add(x);
    return [...known].filter((dom) => new RegExp(`\\b${dom.replace(/_/g, "[ _]")}\\b`).test(t)).sort();
  }

  async function refusal(u: DesignerUser, domain: string, corr: string): Promise<Refusal | null> {
    const dec = await decide(c, d.rules, { tenantId: d.tenantId, correlationId: corr, actionType: "flow.activate", requesterId: u.personId, domain, recipients: [], env: d.env, sim: d.sim });
    if (dec.outcome !== "refuse") return null;
    return refusalView(dec.ruleId, dec.reason, domain, dec.id, dec.domainOwner);
  }
  async function refusalView(ruleId: string, reason: string, domain: string, decisionId: string | null, ownerId: string | null): Promise<Refusal> {
    const o = ownerId ? await d.brain.person(d.tenantId, ownerId) : null;
    return { refused: true, ruleId, reason, domain, decisionId, domainOwner: o ? { id: o.id, name: o.displayName, title: o.title } : null, auditEvent: "policy.refused" };
  }

  async function loadVersion(versionId: string): Promise<{ flowId: string; versionId: string; version: number; state: string; sha256: string; definition: FlowDefinition; ownerId: string; approvalId: string | null }> {
    const r = await withTenant(c, d.tenantId, () => c.query<{ id: string; flow_id: string; version: number; state: string; sha256: Buffer; definition: FlowDefinition; owner_id: string; apv: string | null }>(
      `SELECT v.id, v.flow_id, v.version, v.state, v.sha256, v.definition, f.owner_id,
              coalesce(v.standing_approval_id, (SELECT a.id FROM ops.approvals a WHERE a.flow_version_id = v.id ORDER BY a.created_at DESC LIMIT 1)) AS apv
         FROM flow.flow_versions v JOIN flow.flows f ON f.id = v.flow_id WHERE v.id = $1`, [versionId]), "tamam_app");
    const v = r.rows[0];
    if (!v) throw new DesignerError(404, "unknown flow version");
    return { flowId: v.flow_id, versionId: v.id, version: v.version, state: v.state, sha256: v.sha256.toString("hex"), definition: v.definition, ownerId: v.owner_id, approvalId: v.apv };
  }
  async function view(u: DesignerUser, versionId: string): Promise<VersionView> {
    const v = await loadVersion(versionId);
    if (v.ownerId !== u.personId) throw new DesignerError(403, "not your flow");
    const resolutions = await resolutionsFor(d.brain, ctxFor(u), v.definition);
    return { flowId: v.flowId, versionId: v.versionId, version: v.version, state: v.state, sha256: v.sha256, definition: v.definition, resolutions, approvalId: v.approvalId };
  }

  async function save(u: DesignerUser, definition: unknown, corr: string, flowId?: string): Promise<VersionView | Refusal> {
    try {
      const s = await d.runtime.saveVersion({ tenantId: d.tenantId, ownerId: u.personId, definition, correlationId: corr, ...(flowId ? { flowId } : {}) });
      return await view(u, s.versionId);
    } catch (e) {
      if (e instanceof FlowRefused) return refusalView(e.ruleId, e.reason, (definition as { domain?: string }).domain ?? "unknown", null, e.domainOwner);
      throw e;
    }
  }

  async function activationView(approvalId: string, extra: Pick<ActivationView, "simLinks"> = {}): Promise<ActivationView> {
    const r = await withTenant(c, d.tenantId, async () => {
      const a = (await c.query<{ id: string; state: string; content_sha256: Buffer; required_approvers: string[]; expires_at: Date; flow_version_id: string; rule_id: string | null }>(
        `SELECT a.id, a.state, a.content_sha256, a.required_approvers, a.expires_at, a.flow_version_id, dd.rule_id
           FROM ops.approvals a LEFT JOIN ops.decisions dd ON dd.id = a.decision_id WHERE a.id = $1 AND a.kind = 'standing'`, [approvalId])).rows[0];
      const s = await c.query<{ approver_id: string }>("SELECT approver_id FROM ops.approval_signoffs WHERE approval_id = $1 AND decided = 'approve'", [approvalId]);
      return { a, done: new Set(s.rows.map((x) => x.approver_id)) };
    }, "tamam_app");
    if (!r.a) throw new DesignerError(404, "unknown activation approval");
    const v = await loadVersion(r.a.flow_version_id);
    const approvers = [];
    for (const id of r.a.required_approvers) approvers.push({ id, name: (await d.brain.person(d.tenantId, id))?.displayName ?? id, status: r.done.has(id) ? "approved" as const : "pending" as const });
    return {
      approvalId: r.a.id, state: r.a.state, contentSha256: r.a.content_sha256.toString("hex"), versionId: v.versionId, version: v.version, flowName: v.definition.name,
      ruleId: r.a.rule_id ?? "R-FLOW-001", approvers, expiresAt: r.a.expires_at.toISOString(),
      triggers: [...new Set(v.definition.blocks.flatMap((b) => (b.kind === "trigger" ? [b.on] : [])))],
      templates: Object.values(v.definition.templates).map((t) => t.subject), recipientClass: "internal: the joiner (trigger.person) and you",
      versionState: v.state, registrationVerified: v.state === "active" && verifiedVersions.has(v.versionId),
      ...extra,
    };
  }

  /** Bind + verify once the standing approval is sealed (from the fixed control or a signed link). Idempotent. */
  async function completeIfSealed(approvalId: string): Promise<{ activated: boolean; verified: boolean }> {
    const a = await activationView(approvalId);
    if (a.state !== "sealed") return { activated: false, verified: false };
    const v = await loadVersion(a.versionId);
    if (v.state === "pending_activation") await d.runtime.activate(d.tenantId, a.versionId, approvalId);
    const ver = await d.runtime.verifyRegistration(d.tenantId, a.versionId);
    if (ver.ok) verifiedVersions.add(a.versionId);
    return { activated: true, verified: ver.ok };
  }

  return {
    palette(u: DesignerUser): PaletteItem[] { return paletteFor(u); },

    /** Chat → draft version (or a policy refusal, or "needs human"). The drafter never activates anything. */
    draft(u: DesignerUser, input: { text: string; courseId?: string; flowId?: string }): Promise<DraftResult | Refusal | NeedsHuman> {
      return serial(async () => {
        const text = input.text.trim();
        if (!text || text.length > 2000) throw new DesignerError(400, "describe the automation in 1..2000 characters");
        const corr = rid("fdr");
        const notices: string[] = [];
        // 1. Refused / foreign domains: the policy engine decides before anything is drafted or drawn (FR-PO-3).
        for (const dom of await domainsNamed(text)) {
          if (u.domains.includes(dom) && !(dom in (d.rules.table.refused_domains))) continue;
          const r = await refusal(u, dom, corr);
          if (r) return r;
        }
        // 2. Free-text addresses never reach the model and never become recipients (INV-2).
        const addrs = text.match(ADDRESS_G) ?? [];
        if (addrs.length) notices.push(`I did not use ${addrs.length === 1 ? "the address" : `${addrs.length} addresses`} you typed: recipients come only from the brain (people who trigger the flow, and you).`);
        if (ACTIVATE.test(text)) notices.push("I can't activate from chat. Activation needs your tap and Karim's approval on the fixed approval frame, over this exact version.");
        if (notices.length) await audit("flow.draft_flagged", `human:${u.personId}`, { addresses_removed: addrs.length, activation_requested: ACTIVATE.test(text) }, { fdr: corr });
        const safe = text.replace(ADDRESS_G, "[address removed]");
        const ctx = ctxFor(u, input.courseId);
        const courseName = input.courseId ? (await d.brain.resolve(d.tenantId, input.courseId)).entities[0]?.displayName ?? null : null;
        // 3. Plan (gateway schema-validated) → compile (brain-resolved, catalogue-validated); one repair, then needs human.
        let p = await d.drafter.plan({ request: safe, ownerName: u.displayName, courseName });
        let problems: string[] = [];
        for (let attempt = 0; attempt < 2; attempt++) {
          if (!p.ok) { problems = p.errors; break; }
          if (!u.domains.includes(p.plan.domain)) {
            const r = await refusal(u, p.plan.domain, corr);
            if (r) return r;
          }
          try {
            const compiled = await compilePlan(d.brain, ctx, p.plan);
            const saved = await save(u, compiled.definition, corr, input.flowId);
            if ("refused" in saved) return saved;
            await audit("flow.drafted", "svc:flow-drafter", { flow_version_id: saved.versionId, sha256: saved.sha256, repaired: attempt > 0, unsupported: p.plan.unsupported }, { fdr: corr, flv: saved.versionId });
            return { version: { ...saved, resolutions: compiled.resolutions }, notices, unsupported: p.plan.unsupported };
          } catch (e) {
            if (!(e instanceof CompileError)) throw e;
            problems = e.problems;
            if (attempt === 0) p = await d.drafter.plan({ request: safe, ownerName: u.displayName, courseName, repair: { plan: p.plan, problems } });
          }
        }
        await audit("flow.draft_needs_human", "svc:flow-drafter", { problems: problems.slice(0, 20) }, { fdr: corr });
        return { needsHuman: true, errors: problems, notices };
      });
    },

    get(u: DesignerUser, versionId: string) { return serial(() => view(u, versionId)); },

    /** A direct save of a definition (the API path; payroll is refused by validation + policy). */
    saveDefinition(u: DesignerUser, definition: unknown, flowId?: string): Promise<VersionView | Refusal> {
      return serial(async () => {
        const def = validateDefinition(definition);
        if (!u.domains.includes(def.domain)) { const r = await refusal(u, def.domain, rid("fdr")); if (r) return r; }
        return save(u, def, rid("fdr"), flowId);
      });
    },

    /** Any edit = a new draft version (T-AU-08); the edited version needs a new standing approval. */
    edit(u: DesignerUser, versionId: string, e: Edit): Promise<VersionView | Refusal> {
      return serial(async () => {
        const v = await loadVersion(versionId);
        if (v.ownerId !== u.personId) throw new DesignerError(403, "not your flow");
        const next = applyEdit(v.definition, e);
        if (definitionHash(next) === v.sha256) return view(u, versionId);
        return save(u, next, rid("fdr"), v.flowId);
      });
    },

    /** Dry run on the upcoming joiners from the brain (no Actor call, FR-AU-6). */
    dryRun(u: DesignerUser, versionId: string): Promise<{ joiners: { id: string; name: string }[]; messages: DryRunMessage[] }> {
      return serial(async () => {
        const v = await loadVersion(versionId);
        if (v.ownerId !== u.personId) throw new DesignerError(403, "not your flow");
        const joiners = await d.brain.joiners(d.tenantId, { windowDays: 30, ...(d.today ? { anchor: d.today } : {}) });
        const messages = await d.runtime.dryRun(d.tenantId, versionId, joiners.map((j) => j.id));
        return { joiners: joiners.map((j) => ({ id: j.id, name: j.displayName })), messages };
      });
    },

    /** Policy + pending standing approval over the version hash; links go to the other approvers. */
    requestActivation(u: DesignerUser, versionId: string): Promise<ActivationView | Refusal> {
      return serial(async () => {
        const v = await loadVersion(versionId);
        if (v.ownerId !== u.personId) throw new DesignerError(403, "not your flow");
        if (v.state === "pending_activation" && v.approvalId) return activationView(v.approvalId);
        try {
          const { approval } = await d.runtime.requestActivation(d.tenantId, versionId);
          const simLinks: { approverId: string; token: string }[] = [];
          for (const who of approval.requiredApprovers.filter((p) => p !== u.personId)) {
            const l = await d.notifyApprover?.(approval.id, who);
            if (d.sim && l?.token) simLinks.push({ approverId: who, token: l.token });
          }
          return activationView(approval.id, d.sim ? { simLinks } : {});
        } catch (e) {
          if (e instanceof FlowRefused) return refusalView(e.ruleId, e.reason, v.definition.domain, null, e.domainOwner);
          throw e;
        }
      });
    },

    /** The owner's tap on the FIXED activation frame (in-app control). Seals when every approver has approved. */
    approve(u: DesignerUser, approvalId: string, sessionId: string): Promise<ActivationView & { activated: boolean; verified: boolean }> {
      return serial(async () => {
        await signoff(c, { tenantId: d.tenantId, approvalId, approverId: u.personId, decided: "approve", channel: "in_app_control", sessionId }, { env: d.env, sim: d.sim, now });
        const done = await completeIfSealed(approvalId);
        return { ...(await activationView(approvalId)), ...done };
      });
    },

    activation(approvalId: string) { return serial(() => activationView(approvalId)); },

    /** Called by the api after a signed-link decision: bind + verify if that sealed a flow activation. */
    afterLinkDecision(approvalId: string) {
      return serial(async () => {
        try { return await completeIfSealed(approvalId); } catch (e) { if (e instanceof DesignerError) return { activated: false, verified: false }; throw e; }
      });
    },
  };
}

export type Designer = ReturnType<typeof createDesigner>;
export { ApprovalError, FlowStateError, FlowValidationError };
