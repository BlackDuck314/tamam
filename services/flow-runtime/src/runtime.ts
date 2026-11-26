/**
 * Flow runtime v0 (S1-13; FR-RT-2, FR-AU-1/6/7/8/12, FR-SC-5, INV-11, INV-12; solution-architecture §8.2–8.3).
 *
 *  save        validate (closed catalogue) + policy decision (refused domains refuse the save) → immutable version
 *  activate    policy (flow.activate) → STANDING approval over the version hash (core-approval) → approvers sign off
 *              (existing fixed-control signoff) → `activate` binds the seal, retires the previous live version and
 *              registers the triggers → `verifyRegistration` reads the registration back
 *  run         directory `person.joined` → run → steps on graphile-worker durable timers, job_key = step
 *              idempotency key (flow, version, person, step). Each mail step passes the flow gate: version active,
 *              standing seal bound, policy re-check (current permission version), rate limit; then a `svc:flow-gate`
 *              envelope + rendered template + signed completion-token link go to the Actor.
 *  dry run     same chain walk and rendering through a recording Actor: no Actor call, no op rows (FR-AU-6).
 *
 * Every state change and its audit event share one transaction. Policy decisions, token issue and Actor ops are
 * their own audited transactions (their services own them); the step row records what was prepared so a retry
 * after a crash re-submits the SAME op (the Actor's idempotency key is the second guard).
 */
import { createHash } from "node:crypto";
import { append, hasCorrelationId, newCorrelationId, type AuditEnv } from "@tamam/audit";
import { signEnvelope, type SigningKey } from "@tamam/canonical/seal";
import { issueToken, inviteLink } from "@tamam/completion";
import { ApprovalError, requestStandingApproval, type Approval } from "@tamam/core-approval";
import { decide } from "@tamam/core-policy";
import { withTenant } from "@tamam/db";
import type { LoadedRules } from "@tamam/policy-rules";
import { renderTemplate } from "@tamam/templates";
import { mailContentHash } from "@tamam/totul-port";
import type { TotulDirectoryRead } from "@tamam/totul-port/read";
import type { TotulWebhooks } from "@tamam/totul-port/webhooks";
import { Logger, runMigrations, runOnce, type TaskList } from "graphile-worker";
import type pg from "pg";
import { childrenOf, definitionHash, validateDefinition, type ActionBlock, type Block, type FlowDefinition } from "./definition.js";
import { pgBrain, systemClock, type ActorPort, type ActorSubmitResult, type BrainRead, type Clock, type MailContentLike } from "./ports.js";

export const COMPONENT = "flow-runtime" as const;
export const FLOW_GATE_ISSUER = "svc:flow-gate" as const;
export const STEP_TASK = "flow.step" as const;
/** A step that fires more than this after its due time is audited as `flow.step.late`. */
export const LATE_AFTER_MS = 60_000;
const DAY = 86_400_000;

export class FlowRefused extends Error {
  constructor(readonly ruleId: string, readonly reason: string, readonly domainOwner: string | null = null) {
    super(`flow refused by ${ruleId}: ${reason}`);
    this.name = "FlowRefused";
  }
}
export class FlowStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FlowStateError";
  }
}

export interface FlowRuntimeOptions {
  pool: pg.Pool;
  actor: ActorPort;
  /** The flow gate's Ed25519 op-envelope key (vault `core/flow-gate/envelope` in production). */
  flowGateKey: SigningKey;
  /** Completion-token HMAC key for the course version (vault `core/completion/hmac`, ADR-113/116). */
  completionKey: Uint8Array;
  rules: LoadedRules;
  env: AuditEnv;
  sim: boolean;
  clock?: Clock;
  brain?: BrainRead;
  /** Directory read port: start dates come from the directory, never from a webhook body. */
  directory?: Pick<TotulDirectoryRead, "getPerson">;
  /** Test-only fault injection (forced restart, T-RT-01). */
  faults?: { afterSubmit?: (idem: string) => void };
}

export interface SavedVersion { flowId: string; versionId: string; version: number; sha256: string }
export interface DryRunMessage { personId: string; step: string; to: string; subject: string; body: string }

type Q = pg.ClientBase;
const ids = (p: string, seed: string) => `${p}_${createHash("sha256").update(seed).digest("hex").slice(0, 20)}`;
const rnd = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(16).slice(2, 10)}`;
const stepKey = (flowId: string, version: number, personId: string, step: string) => `${flowId}:v${version}:${personId}:${step}`;

interface VersionRow { id: string; flow_id: string; version: number; definition: FlowDefinition; sha256: Buffer; state: string; standing_approval_id: string | null; owner_id: string; tenant_id: string }

export function createFlowRuntime(o: FlowRuntimeOptions) {
  const clock = o.clock ?? systemClock;
  const brain = o.brain ?? pgBrain;
  const now = () => clock.now();
  const ctx = { env: o.env, sim: o.sim, now };
  const auditOn = (c: Q, tenantId: string, eventType: string, payload: Record<string, unknown>, correlation: Record<string, string> = {}, actor: string = FLOW_GATE_ISSUER) =>
    append(c, { tenantId, component: COMPONENT, eventType, actorIdentity: actor, env: o.env, sim: o.sim,
      // FR-OB-1: every event carries a correlation ID; events with no natural one (rejections, ignored triggers) get a request ID.
      correlation: hasCorrelationId(correlation) ? correlation : { ...correlation, req: newCorrelationId("req") }, payload: payload as never, ts: now() });
  async function withClient<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await o.pool.connect();
    try { return await fn(c); } finally { c.release(); }
  }
  const tx = <T>(c: Q, tenantId: string, fn: () => Promise<T>) => withTenant(c, tenantId, fn, "tamam_app");

  async function loadVersion(c: Q, tenantId: string, versionId: string, lock = false): Promise<VersionRow> {
    const { rows } = await c.query<VersionRow>(
      `SELECT v.id, v.flow_id, v.version, v.definition, v.sha256, v.state, v.standing_approval_id, v.tenant_id, f.owner_id
         FROM flow.flow_versions v JOIN flow.flows f ON f.id = v.flow_id WHERE v.id = $1 AND v.tenant_id = $2 ${lock ? "FOR UPDATE OF v" : ""}`, [versionId, tenantId]);
    if (!rows[0]) throw new FlowStateError(`unknown flow version ${versionId}`);
    return rows[0];
  }

  /** Insert a step row and its durable timer in the caller's transaction (no-op if the idempotency key exists). */
  async function schedule(c: Q, tenantId: string, v: VersionRow, runId: string, personId: string, from: string, base: Date): Promise<void> {
    for (const b of childrenOf(v.definition, from)) {
      const due = b.kind === "wait" ? new Date(base.getTime() + b.days * DAY) : base;
      const key = stepKey(v.flow_id, v.version, personId, b.id);
      const ins = await c.query(
        `INSERT INTO flow.run_steps (run_id, step_key, state, idempotency_key, due_at) VALUES ($1,$2,'scheduled',$3,$4) ON CONFLICT DO NOTHING`,
        [runId, b.id, key, due]);
      if (!ins.rowCount) continue;
      await c.query("SELECT flow.add_step_job($1::json, $2, $3)", [JSON.stringify({ tenantId, runId, step: b.id }), due, key]);
      await auditOn(c, tenantId, "flow.step.scheduled", { run_id: runId, step: b.id, idempotency_key: key, due_at: due.toISOString() }, { run: runId, flv: v.id });
    }
  }

  // ---------------------------------------------------------------- save (immutable versions, T-AU-08)

  /** Save a definition as a NEW immutable version (draft). Refused domains (payroll…) are refused here (FR-PO-2). */
  async function saveVersion(input: { tenantId: string; ownerId: string; flowId?: string; definition: unknown; correlationId?: string }): Promise<SavedVersion> {
    const def = validateDefinition(input.definition);
    return withClient(async (c) => {
      const d = await decide(c, o.rules, {
        tenantId: input.tenantId, correlationId: input.correlationId ?? `flow_save:${input.flowId ?? "new"}`, actionType: "flow.activate",
        requesterId: input.ownerId, domain: def.domain, recipients: [], env: o.env, sim: o.sim,
      });
      if (d.outcome === "refuse") {
        await tx(c, input.tenantId, () => auditOn(c, input.tenantId, "flow.save_refused", { rule_id: d.ruleId, domain: def.domain, decision: d.id, domain_owner: d.domainOwner }, { dec: d.id }, `human:${input.ownerId}`));
        throw new FlowRefused(d.ruleId, d.reason, d.domainOwner);
      }
      const sha = definitionHash(def);
      return tx(c, input.tenantId, async () => {
        let flowId = input.flowId;
        if (flowId) {
          const f = await c.query<{ owner_id: string; domain: string }>("SELECT owner_id, domain FROM flow.flows WHERE id = $1 FOR UPDATE", [flowId]);
          if (!f.rows[0]) throw new FlowStateError(`unknown flow ${flowId}`);
          if (f.rows[0].domain !== def.domain) throw new FlowStateError("a flow's domain cannot change; create a new flow");
        } else {
          flowId = rnd("flw");
          await c.query("INSERT INTO flow.flows (id, tenant_id, owner_id, name, domain, created_at) VALUES ($1,$2,$3,$4,$5,$6)",
            [flowId, input.tenantId, input.ownerId, def.name, def.domain, now()]);
        }
        const n = await c.query<{ n: number }>("SELECT coalesce(max(version), 0)::int + 1 AS n FROM flow.flow_versions WHERE flow_id = $1", [flowId]);
        const version = n.rows[0]!.n;
        const versionId = `flv_${flowId.slice(4)}_v${version}`;
        await c.query(
          `INSERT INTO flow.flow_versions (id, tenant_id, flow_id, version, definition, sha256, state, created_by, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,'draft',$7,$8)`,
          [versionId, input.tenantId, flowId, version, JSON.stringify(def), Buffer.from(sha, "hex"), input.ownerId, now()]);
        await auditOn(c, input.tenantId, "flow.version_saved", { flow_id: flowId, flow_version_id: versionId, version, sha256: sha, domain: def.domain, decision: d.id },
          { flv: versionId, dec: d.id }, `human:${input.ownerId}`);
        return { flowId, versionId, version, sha256: sha };
      });
    });
  }

  // ---------------------------------------------------------------- activation (standing approval, FR-SC-5)

  /** Policy decision + pending standing approval over the exact version hash. */
  async function requestActivation(tenantId: string, versionId: string): Promise<{ approval: Approval; decisionId: string }> {
    return withClient(async (c) => {
      const v = await tx(c, tenantId, () => loadVersion(c, tenantId, versionId));
      if (v.state !== "draft") throw new FlowStateError(`version is ${v.state}`);
      // The stored bytes must still hash to the stored hash (and validate) before anyone is asked to approve them.
      const def = validateDefinition(v.definition);
      if (definitionHash(def) !== v.sha256.toString("hex")) throw new FlowStateError("stored definition does not match its hash");
      const d = await decide(c, o.rules, {
        tenantId, correlationId: `flow_activate:${versionId}`, actionType: "flow.activate", requesterId: v.owner_id, domain: def.domain,
        recipients: [], flowVersionId: versionId, env: o.env, sim: o.sim,
      });
      if (d.outcome === "refuse") {
        await tx(c, tenantId, () => auditOn(c, tenantId, "flow.activation_refused", { flow_version_id: versionId, rule_id: d.ruleId, decision: d.id }, { flv: versionId, dec: d.id }));
        throw new FlowRefused(d.ruleId, d.reason, d.domainOwner);
      }
      const approval = await requestStandingApproval(c, {
        tenantId, decisionId: d.id,
        canonical: { flow_id: v.flow_id, flow_version_id: versionId, version: v.version, sha256: v.sha256.toString("hex"), domain: def.domain },
      }, ctx);
      await tx(c, tenantId, async () => {
        await c.query("UPDATE flow.flow_versions SET state = 'pending_activation' WHERE id = $1", [versionId]);
        await auditOn(c, tenantId, "flow.activation_requested", { flow_version_id: versionId, approval_id: approval.id, sha256: approval.contentSha256 }, { flv: versionId, apv: approval.id });
      });
      return { approval, decisionId: d.id };
    });
  }

  /** Bind a SEALED standing approval to its version, retire the previous live version, register triggers. */
  async function activate(tenantId: string, versionId: string, approvalId: string): Promise<void> {
    await withClient((c) => tx(c, tenantId, async () => {
      const v = await loadVersion(c, tenantId, versionId, true);
      const a = (await c.query<{ state: string; kind: string; flow_version_id: string | null; content_sha256: Buffer; expires_at: Date }>(
        "SELECT state, kind, flow_version_id, content_sha256, expires_at FROM ops.approvals WHERE id = $1 AND tenant_id = $2", [approvalId, tenantId])).rows[0];
      if (v.state !== "pending_activation") throw new FlowStateError(`version is ${v.state}`);
      if (!a || a.kind !== "standing" || a.state !== "sealed") throw new ApprovalError("not_sealed", "standing approval is not sealed");
      if (a.flow_version_id !== versionId || !a.content_sha256.equals(v.sha256)) throw new ApprovalError("op_mismatch", "standing approval is for another version");
      if (a.expires_at <= now()) throw new ApprovalError("expired", "standing approval expired");
      const prev = await c.query<{ id: string }>("UPDATE flow.flow_versions SET state = 'retired' WHERE flow_id = $1 AND state IN ('active','paused') AND id <> $2 RETURNING id", [v.flow_id, versionId]);
      for (const p of prev.rows) await auditOn(c, tenantId, "flow.version_retired", { flow_version_id: p.id, replaced_by: versionId }, { flv: p.id });
      await c.query("UPDATE flow.flow_versions SET state = 'active', standing_approval_id = $2, activated_at = $3 WHERE id = $1", [versionId, approvalId, now()]);
      for (const t of new Set(v.definition.blocks.filter((b) => b.kind === "trigger").map((b) => (b as { on: string }).on))) {
        await c.query("INSERT INTO flow.trigger_subscriptions (tenant_id, flow_version_id, trigger, registered_at) VALUES ($1,$2,$3,$4)", [tenantId, versionId, t, now()]);
      }
      await auditOn(c, tenantId, "flow.activated", { flow_version_id: versionId, approval_id: approvalId, sha256: v.sha256.toString("hex") }, { flv: versionId, apv: approvalId });
    }));
  }

  /** Verifier read-back of the registration (§8.2): live, bound to its seal, every trigger registered. */
  async function verifyRegistration(tenantId: string, versionId: string): Promise<{ ok: boolean; problems: string[] }> {
    return withClient((c) => tx(c, tenantId, async () => {
      const v = await loadVersion(c, tenantId, versionId);
      const subs = (await c.query<{ trigger: string }>("SELECT trigger FROM flow.trigger_subscriptions WHERE flow_version_id = $1", [versionId])).rows.map((r) => r.trigger).sort();
      const want = [...new Set(v.definition.blocks.filter((b) => b.kind === "trigger").map((b) => (b as { on: string }).on))].sort();
      const a = v.standing_approval_id ? (await c.query<{ state: string; content_sha256: Buffer }>("SELECT state, content_sha256 FROM ops.approvals WHERE id = $1", [v.standing_approval_id])).rows[0] : undefined;
      const problems = [
        ...(v.state === "active" ? [] : [`state ${v.state}`]),
        ...(a && a.state === "sealed" && a.content_sha256.equals(v.sha256) ? [] : ["standing approval not sealed over this version"]),
        ...(JSON.stringify(subs) === JSON.stringify(want) ? [] : [`registered ${subs.join(",")} != ${want.join(",")}`]),
      ];
      await auditOn(c, tenantId, problems.length ? "flow.registration_failed" : "flow.registration_verified", { flow_version_id: versionId, triggers: subs, problems },
        { flv: versionId }, "system:verifier");
      return { ok: problems.length === 0, problems };
    }));
  }

  // ---------------------------------------------------------------- triggers

  /** `person.joined`: one run per (active version, person); the first steps are timed from the start date. */
  async function onPersonJoined(tenantId: string, personId: string): Promise<string[]> {
    return withClient(async (c) => {
      const person = await brain.person(c, tenantId, personId);
      const start = o.directory ? (await o.directory.getPerson(personId)).startDate : undefined;
      return tx(c, tenantId, async () => {
        if (!person) {
          await auditOn(c, tenantId, "flow.trigger_ignored", { trigger: "person.joined", person_id: personId, reason: "not a confirmed brain person (INV-2)" });
          return [];
        }
        const vs = await c.query<{ flow_version_id: string }>(
          `SELECT s.flow_version_id FROM flow.trigger_subscriptions s JOIN flow.flow_versions v ON v.id = s.flow_version_id
            WHERE s.trigger = 'person.joined' AND v.state = 'active' ORDER BY s.flow_version_id`);
        const runs: string[] = [];
        // Week 1: the joiner's first day, 09:00 Asia/Dubai (05:00Z); now if that has passed (A-7 default pending).
        const firstDay = start ? new Date(`${start}T05:00:00.000Z`) : now();
        const base = firstDay > now() ? firstDay : now();
        for (const { flow_version_id } of vs.rows) {
          const v = await loadVersion(c, tenantId, flow_version_id);
          const runId = ids("run", `${flow_version_id}:${personId}:operation`);
          const ins = await c.query(
            `INSERT INTO flow.runs (id, tenant_id, flow_version_id, trigger, subject_id, state, kind, started_at)
             VALUES ($1,$2,$3,'person.joined',$4,'running','operation',$5) ON CONFLICT DO NOTHING`, [runId, tenantId, flow_version_id, personId, now()]);
          if (!ins.rowCount) continue;
          await auditOn(c, tenantId, "flow.run.started", { run_id: runId, flow_version_id, trigger: "person.joined", person_id: personId }, { run: runId, flv: flow_version_id });
          for (const t of v.definition.blocks) if (t.kind === "trigger" && t.on === "person.joined") await schedule(c, tenantId, v, runId, personId, t.id, base);
          runs.push(runId);
        }
        return runs;
      });
    });
  }

  /** Directory webhook from Totul/TotulSim: verified, then `person.joined` by person id only (the body is not trusted for data). */
  async function ingestDirectoryWebhook(tenantId: string, webhooks: TotulWebhooks, raw: Uint8Array, headers: Record<string, string | undefined>): Promise<string[]> {
    const v = webhooks.verify(raw, headers);
    if (!v.ok) {
      await withClient((c) => tx(c, tenantId, () => auditOn(c, tenantId, "flow.webhook_rejected", { reason: v.reason }, {}, "system:ingest")));
      return [];
    }
    const pid = (v.payload as { personId?: unknown } | null)?.personId;
    if (v.type !== "person.joined" || typeof pid !== "string") return [];
    return onPersonJoined(tenantId, pid);
  }

  /** `course.completed` (from the completion service after a valid token): record the fact and run its chain. */
  async function onCourseCompleted(tenantId: string, ev: { runId: string; personId: string; courseVersion: string }): Promise<void> {
    await withClient((c) => tx(c, tenantId, async () => {
      const run = (await c.query<{ flow_version_id: string; subject_id: string }>("SELECT flow_version_id, subject_id FROM flow.runs WHERE id = $1", [ev.runId])).rows[0];
      if (!run || run.subject_id !== ev.personId) {
        await auditOn(c, tenantId, "flow.trigger_ignored", { trigger: "course.completed", run_id: ev.runId, reason: "unknown run or person" });
        return;
      }
      const ins = await c.query("INSERT INTO flow.completions (tenant_id, person_id, course_version, run_id, completed_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
        [tenantId, ev.personId, ev.courseVersion, ev.runId, now()]);
      if (!ins.rowCount) return;
      await auditOn(c, tenantId, "flow.completion_recorded", { run_id: ev.runId, person_id: ev.personId, course_version: ev.courseVersion }, { run: ev.runId }, "system:completion");
      const v = await loadVersion(c, tenantId, run.flow_version_id);
      if (v.state !== "active") return;
      for (const t of v.definition.blocks) if (t.kind === "trigger" && t.on === "course.completed") await schedule(c, tenantId, v, ev.runId, ev.personId, t.id, now());
    }));
  }

  // ---------------------------------------------------------------- step execution (the flow gate)

  async function setStep(c: Q, tenantId: string, runId: string, step: string, state: string, event: string, payload: Record<string, unknown>, extra: { opId?: string; detail?: unknown } = {}) {
    await c.query("UPDATE flow.run_steps SET state = $3, actor_op_id = coalesce($4, actor_op_id), detail = coalesce($5::jsonb, detail) WHERE run_id = $1 AND step_key = $2",
      [runId, step, state, extra.opId ?? null, extra.detail === undefined ? null : JSON.stringify(extra.detail)]);
    await auditOn(c, tenantId, event, { run_id: runId, step, ...payload }, { run: runId });
  }

  interface Prepared { content: MailContentLike; opId: string; decisionId: string }

  async function runStep(payload: { tenantId: string; runId: string; step: string }): Promise<void> {
    const { tenantId, runId, step } = payload;
    await withClient(async (c) => {
      // Phase 1: claim + gate, or finish internal steps entirely inside one transaction.
      const phase = await tx(c, tenantId, async () => {
        const s = (await c.query<{ state: string; idempotency_key: string; due_at: Date; fired_at: Date | null; detail: Prepared | null }>(
          "SELECT state, idempotency_key, due_at, fired_at, detail FROM flow.run_steps WHERE run_id = $1 AND step_key = $2 FOR UPDATE", [runId, step])).rows[0];
        if (!s || s.state !== "scheduled") return { kind: "noop" as const };
        const run = (await c.query<{ flow_version_id: string; subject_id: string }>("SELECT flow_version_id, subject_id FROM flow.runs WHERE id = $1", [runId])).rows[0]!;
        const v = await loadVersion(c, tenantId, run.flow_version_id);
        const block = v.definition.blocks.find((b) => b.id === step) as Exclude<Block, { kind: "trigger" | "approval" }> | undefined;
        if (!block) throw new FlowStateError(`step ${step} not in version ${v.id}`);
        const firedAt = s.fired_at ?? now();
        if (!s.fired_at) {
          const delay = firedAt.getTime() - s.due_at.getTime();
          await c.query("UPDATE flow.run_steps SET fired_at = $3, delay_ms = $4 WHERE run_id = $1 AND step_key = $2", [runId, step, firedAt, Math.max(0, delay)]);
          if (delay > LATE_AFTER_MS) await auditOn(c, tenantId, "flow.step.late", { run_id: runId, step, delay_ms: delay }, { run: runId });
        }
        if (v.state === "retired") { await setStep(c, tenantId, runId, step, "skipped", "flow.step.skipped", { reason: "version retired" }); return { kind: "noop" as const }; }
        if (v.state !== "active") { await setStep(c, tenantId, runId, step, "held", "flow.step.held", { reason: `version ${v.state}` }); return { kind: "noop" as const }; }
        const done = async (event: string, p: Record<string, unknown> = {}) => {
          await setStep(c, tenantId, runId, step, "done", event, p);
          await schedule(c, tenantId, v, runId, run.subject_id, step, now());
          return { kind: "noop" as const };
        };
        if (block.kind === "wait") return done("flow.step.done", { kind: "wait" });
        if (block.kind === "condition") {
          const completed = (await c.query("SELECT 1 FROM flow.completions WHERE person_id = $1 AND course_version = $2", [run.subject_id, v.definition.course.version])).rowCount;
          if (completed) { await setStep(c, tenantId, runId, step, "skipped", "flow.step.skipped", { reason: "completed", test: block.test }); return { kind: "noop" as const }; }
          return done("flow.step.done", { kind: "condition", test: block.test, result: true });
        }
        if (block.op === "notify.owner") {
          await c.query("INSERT INTO flow.notifications (tenant_id, recipient_id, kind, detail, created_at) VALUES ($1,$2,'course.completed',$3,$4)",
            [tenantId, v.owner_id, JSON.stringify({ run_id: runId, person_id: run.subject_id, course_version: v.definition.course.version }), now()]);
          await auditOn(c, tenantId, "flow.owner_notified", { run_id: runId, owner: v.owner_id, person_id: run.subject_id }, { run: runId });
          return done("flow.step.done", { kind: "notify.owner" });
        }
        if (s.detail?.content) return { kind: "submit" as const, v, run, block, prepared: s.detail, key: s.idempotency_key };
        // Rate limit (FR-AU-12): sends prepared for this version in the last 24 h; exceeding it pauses the flow.
        const sent = await c.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM flow.run_steps st JOIN flow.runs r ON r.id = st.run_id
            WHERE r.flow_version_id = $1 AND st.detail ? 'content' AND st.fired_at > $2`, [v.id, new Date(now().getTime() - DAY)]);
        if (sent.rows[0]!.n >= v.definition.rate_limit.sends_per_day) {
          await c.query("UPDATE flow.flow_versions SET state = 'paused' WHERE id = $1 AND state = 'active'", [v.id]);
          await c.query("INSERT INTO ops.alerts (tenant_id, kind, severity, detail) VALUES ($1,'flow.rate_limited','warning',$2)",
            [tenantId, JSON.stringify({ flow_version_id: v.id, sends_per_day: v.definition.rate_limit.sends_per_day })]);
          await auditOn(c, tenantId, "flow.paused", { flow_version_id: v.id, reason: "rate_limit", sends_per_day: v.definition.rate_limit.sends_per_day }, { flv: v.id });
          await setStep(c, tenantId, runId, step, "held", "flow.step.held", { reason: "rate_limit" });
          return { kind: "noop" as const };
        }
        return { kind: "prepare" as const, v, run, block, key: s.idempotency_key };
      });
      if (phase.kind === "noop") return;
      const { v, run, block, key } = phase;
      if (block.kind !== "action" || block.op !== "mail.send_template") throw new FlowStateError("unreachable");
      let prepared: Prepared;
      if (phase.kind === "submit") prepared = phase.prepared;
      else {
        // Phase 2: policy re-check with the CURRENT permission version (INV-12), then render with a signed token link.
        const d = await decide(c, o.rules, {
          tenantId, correlationId: runId, actionType: "mail.send_template", requesterId: v.owner_id, domain: v.definition.domain,
          recipients: [run.subject_id], flowVersionId: v.id, env: o.env, sim: o.sim,
        });
        if (d.outcome === "refuse") {
          await tx(c, tenantId, () => setStep(c, tenantId, runId, step, "refused", "flow.step.refused", { rule_id: d.ruleId, decision: d.id }));
          return;
        }
        const [person, owner] = [await brain.person(c, tenantId, run.subject_id), await brain.person(c, tenantId, v.owner_id)];
        if (!person || !owner) {
          await tx(c, tenantId, () => setStep(c, tenantId, runId, step, "refused", "flow.step.refused", { reason: "person or owner not confirmed in brain" }));
          return;
        }
        const tpl = v.definition.templates[block.template]!;
        const vars: Record<string, string> = { first_name: person.displayName.split(" ")[0]! };
        if ("link" in tpl.vars) {
          const token = await issueToken({ client: c, key: o.completionKey, env: o.env, sim: o.sim, now }, {
            tenantId, runId, personId: run.subject_id, courseVersion: v.definition.course.version });
          vars["link"] = inviteLink(v.definition.course.site, token);
        }
        const r = renderTemplate(tpl, vars);
        prepared = { content: { from: owner.email, to: [person.email], cc: [], subject: r.subject, body: r.body }, opId: ids("aop", key), decisionId: d.id };
        await tx(c, tenantId, () => setStep(c, tenantId, runId, step, "scheduled", "flow.step.prepared", { decision: d.id, op_id: prepared.opId, template: block.template }, { detail: prepared }));
      }
      // Phase 3: the flow gate signs the envelope; the Actor re-checks everything (seal, version, template, allow-list).
      const envelope = signEnvelope(o.flowGateKey, {
        op_id: prepared.opId, tenant_id: tenantId, op: block.op, approval_id: v.standing_approval_id!, flow_version_id: v.id, run_id: runId,
        payload_sha256: mailContentHash(prepared.content), idempotency_key: key, exp: Math.floor(now().getTime() / 1000) + 15 * 60,
      });
      const res: ActorSubmitResult = await o.actor.submit(envelope, prepared.content);
      o.faults?.afterSubmit?.(key);
      await tx(c, tenantId, async () => {
        if (res.status === "done") {
          await setStep(c, tenantId, runId, step, "done", "flow.step.done", { kind: block.op, op_id: res.opId ?? null, external_ref: res.externalRef ?? null }, res.opId ? { opId: res.opId } : {});
          await schedule(c, tenantId, v, runId, run.subject_id, step, now());
        } else if (res.status === "held" || res.status === "queued") {
          await setStep(c, tenantId, runId, step, "held", "flow.step.held", { reason: `actor ${res.status}`, op_id: res.opId ?? null }, res.opId ? { opId: res.opId } : {});
        } else {
          await setStep(c, tenantId, runId, step, res.status === "refused" ? "refused" : "failed", `flow.step.${res.status}`, { reason: res.reason ?? res.error ?? null });
        }
      });
    });
  }

  const tasks: TaskList = { [STEP_TASK]: async (payload) => runStep(payload as { tenantId: string; runId: string; step: string }) };
  const quiet = new Logger(() => () => undefined);

  /** Install graphile-worker's schema and the app role's single scheduling entry point. Run by the deploy role. */
  async function installWorker(): Promise<void> {
    await runMigrations({ pgPool: o.pool, logger: quiet });
    await withClient(async (c) => {
      // graphile's private tables are RLS-locked to their owner. The app role gets exactly one capability: add a
      // `flow.step` job, through a SECURITY DEFINER wrapper (no general queue access).
      await c.query(`CREATE OR REPLACE FUNCTION flow.add_step_job(payload json, run_at timestamptz, job_key text) RETURNS void
          LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS
          $f$ SELECT graphile_worker.add_job('${STEP_TASK}', payload, run_at => run_at, job_key => job_key, max_attempts => 5) $f$;
        REVOKE ALL ON FUNCTION flow.add_step_job(json, timestamptz, text) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION flow.add_step_job(json, timestamptz, text) TO tamam_app;`);
    });
  }

  /** Run every job due at the clock's now, then return (tests, sandbox ticks). The long-running worker uses `run`. */
  const runDue = () => runOnce({ pgPool: o.pool, taskList: tasks, useNodeTime: true, noHandleSignals: true, logger: quiet });

  // ---------------------------------------------------------------- dry run (FR-AU-6)

  /** Walk every chain for the given people and render each message. Nothing reaches the Actor; no op rows. */
  async function dryRun(tenantId: string, versionId: string, personIds: string[]): Promise<DryRunMessage[]> {
    return withClient(async (c) => {
      const v = await tx(c, tenantId, () => loadVersion(c, tenantId, versionId));
      const owner = await brain.person(c, tenantId, v.owner_id);
      const out: DryRunMessage[] = [];
      const recording: ActorPort = { submit: async (_e, content) => { out.push({ personId: "", step: "", to: content.to.join(","), subject: content.subject, body: content.body }); return { status: "done" }; } };
      for (const pid of personIds) {
        const person = await brain.person(c, tenantId, pid);
        if (!person || !owner) continue;
        const walk = async (from: string): Promise<void> => {
          for (const b of childrenOf(v.definition, from)) {
            if (b.kind === "action" && b.op === "mail.send_template") {
              const tpl = v.definition.templates[(b as Extract<ActionBlock, { template: string }>).template]!;
              const r = renderTemplate(tpl, { first_name: person.displayName.split(" ")[0]!, ...("link" in tpl.vars ? { link: `${v.definition.course.site}?t=dry-run` } : {}) });
              await recording.submit(null, { from: owner.email, to: [person.email], cc: [], subject: r.subject, body: r.body });
              Object.assign(out[out.length - 1]!, { personId: pid, step: b.id });
            }
            await walk(b.id);
          }
        };
        for (const t of v.definition.blocks) if (t.kind === "trigger") await walk(t.id);
      }
      await tx(c, tenantId, () => auditOn(c, tenantId, "flow.dry_run", { flow_version_id: versionId, people: personIds.length, messages: out.length }, { flv: versionId }));
      return out;
    });
  }

  return { saveVersion, requestActivation, activate, verifyRegistration, onPersonJoined, ingestDirectoryWebhook, onCourseCompleted, runStep, dryRun, installWorker, runDue, tasks };
}

export type FlowRuntime = ReturnType<typeof createFlowRuntime>;
