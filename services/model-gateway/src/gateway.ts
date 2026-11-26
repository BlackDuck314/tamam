/**
 * Model gateway v1 (S1-06; §11, FR-RT-5, FR-RT-6, NFR-OBS-2).
 *
 * Per attempt: secret-pattern refusal → halt check (`rt.model_halt`, all or per provider) → cap check (`rt.caps`,
 * tenant/day and session) → provider call (primary, then fallback on provider error) → `rt.llm_calls` row +
 * `llm.call` audit event in ONE transaction. Halt and caps are checked before EVERY provider attempt, including the
 * schema-repair retry and the fallback, so a halt set while a call is in flight blocks the very next provider request.
 * Worker roles (reader, research, composer, flow_drafter) have `tools` stripped. Structured output is validated
 * here; one repair retry; still invalid → `{ok:false, reason:"schema_invalid"}` and the caller marks "needs human".
 */
import { randomBytes } from "node:crypto";
import { append, newCorrelationId, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import type pg from "pg";
import { GatewayError, WORKER_ROLES, type ChatMessage, type CompletionRequest, type ModelCaller } from "./client.js";
import type { ProviderConfig, RoutingConfig, SecretResolver } from "./config.js";
import { costUsd, openAICompatible, ProviderError, type Provider, type ProviderReply } from "./providers.js";
import { assertSupportedSchema, parseAndValidate } from "./schema.js";

export const COMPONENT = "model-gateway" as const;
export const GATEWAY_IDENTITY = "svc:model-gateway" as const;

/** Patterns that must never be sent to a provider (§14). */
export const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9_-]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bglpat-[A-Za-z0-9_-]{20,}/,
  /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
];

export interface GatewayOptions {
  client: pg.ClientBase;
  config: RoutingConfig;
  secrets: SecretResolver;
  env: AuditEnv;
  sim?: boolean;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

type Outcome = "ok" | "schema_invalid" | "provider_error" | "capped" | "halted";

const newId = () => `llm_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;

export interface Gateway extends ModelCaller {
  /** Set or clear the model kill flag (`provider` '*' = all; `tenantId` '*' = every tenant). Part of brakes "full stop". */
  setHalt(tenantId: string, provider: string, engaged: boolean, by: string, reason?: string): Promise<void>;
  /** Set a spend cap (sandbox defaults: $1/session, $10/day [P]). */
  setCap(tenantId: string, scope: "tenant" | "session", limitUsd: number): Promise<void>;
}

export function createGateway(opts: GatewayOptions): Gateway {
  const { client, config } = opts;
  const now = () => (opts.now ? opts.now() : new Date());
  const providers = new Map<string, Provider>(
    Object.values(config.providers).map((p) => [p.id, openAICompatible(p, opts.secrets, opts.fetchImpl)]));
  // One pg client: serialise DB sections so concurrent calls never interleave transactions.
  let lock: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = lock.then(fn, fn);
    lock = run.catch(() => undefined);
    return run;
  };

  async function guard(req: CompletionRequest, p: ProviderConfig): Promise<void> {
    return serial(() => withTenant(client, req.tenantId, async () => {
      const halted = await client.query(
        `SELECT 1 FROM rt.model_halt WHERE engaged AND tenant_id IN ($1, '*') AND provider IN ($2, '*') LIMIT 1`, [req.tenantId, p.id]);
      if (halted.rowCount) {
        throw new GatewayError("halted", "model calls are halted (model.halt)");
      }
      const caps = await client.query<{ scope: string; limit_usd: string; spent: string }>(
        `SELECT c.scope, c.limit_usd,
           CASE c.scope
             WHEN 'tenant' THEN (SELECT coalesce(sum(cost_usd_est),0) FROM rt.llm_calls WHERE tenant_id = $1 AND at >= date_trunc('day', $3::timestamptz, 'UTC'))
             ELSE (SELECT coalesce(sum(cost_usd_est),0) FROM rt.llm_calls WHERE tenant_id = $1 AND session_id = $2)
           END AS spent
         FROM rt.caps c WHERE c.tenant_id = $1 AND (c.scope = 'tenant' OR $2::text IS NOT NULL)`,
        [req.tenantId, req.sessionId ?? null, now()]);
      const hit = caps.rows.find((c) => Number(c.spent) >= Number(c.limit_usd));
      if (hit) {
        throw new GatewayError("cap_exceeded", `${hit.scope} budget reached (paused: budget)`);
      }
    }, "tamam_app")).catch((e: unknown) => {
      // A refused call is still metered and audited (its own transaction; the check transaction rolled back).
      if (e instanceof GatewayError && (e.code === "halted" || e.code === "cap_exceeded")) {
        return serial(() => withTenant(client, req.tenantId, () =>
          record(req, p, { outcome: e.code === "halted" ? "halted" : "capped", attempt: 0, latencyMs: 0, toolsStripped: false }), "tamam_app"))
          .then(() => { throw e; });
      }
      throw e;
    });
  }

  interface Rec { outcome: Outcome; attempt: number; latencyMs: number; toolsStripped: boolean; reply?: ProviderReply; schemaOk?: boolean | null }

  /** Must run inside withTenant: row + audit event commit together. */
  async function record(req: CompletionRequest, p: ProviderConfig, r: Rec): Promise<string> {
    const id = newId();
    const at = now();
    const cost = r.reply ? costUsd(p, r.reply) : 0;
    await client.query(
      `INSERT INTO rt.llm_calls (id, tenant_id, correlation, session_id, role, model, provider, region, tokens_in, tokens_out,
         cost_usd_est, latency_ms, outcome, schema_ok, tools_stripped, attempt, at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [id, req.tenantId, JSON.stringify(req.correlation ?? {}), req.sessionId ?? null, req.role, p.model, p.id, p.region ?? null,
        r.reply?.tokensIn ?? 0, r.reply?.tokensOut ?? 0, cost, r.latencyMs, r.outcome, r.schemaOk ?? null, r.toolsStripped, r.attempt, at]);
    await append(client, {
      tenantId: req.tenantId, component: COMPONENT, eventType: "llm.call", actorIdentity: GATEWAY_IDENTITY, env: opts.env, sim: opts.sim ?? false,
      correlation: { ...(req.correlation ?? {}), llm: id }, ts: at,
      payload: {
        call_id: id, role: req.role, provider: p.id, model: p.model, region: p.region ?? null, tokens_in: r.reply?.tokensIn ?? 0,
        tokens_out: r.reply?.tokensOut ?? 0, cost_usd_est: cost, latency_ms: r.latencyMs, outcome: r.outcome,
        schema_ok: r.schemaOk ?? null, tools_stripped: r.toolsStripped, attempt: r.attempt,
      },
    });
    return id;
  }

  async function attempt(req: CompletionRequest, messages: ChatMessage[], n: number, callIds: string[]): Promise<{ reply: ProviderReply; p: ProviderConfig }> {
    const route = config.roles[req.role];
    const chain = route.fallback ? [route.primary, route.fallback] : [route.primary];
    const toolsStripped = WORKER_ROLES.has(req.role) && (req.tools?.length ?? 0) > 0;
    let last: unknown;
    for (const pid of chain) {
      const p = config.providers[pid]!;
      await guard(req, p);
      const t0 = Date.now();
      try {
        const reply = await providers.get(pid)!.chat({
          messages,
          ...(req.schema ? { schema: req.schema } : {}),
          ...(!WORKER_ROLES.has(req.role) && req.tools?.length ? { tools: req.tools } : {}),
          ...(req.maxTokens !== undefined ? { maxTokens: req.maxTokens } : {}),
          ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        });
        return { reply, p };
      } catch (e) {
        if (!(e instanceof ProviderError)) throw e;
        last = e;
        callIds.push(await serial(() => withTenant(client, req.tenantId, () =>
          record(req, p, { outcome: "provider_error", attempt: n, latencyMs: Date.now() - t0, toolsStripped }), "tamam_app")));
      }
    }
    throw new GatewayError("provider_error", (last as Error).message);
  }

  return {
    async complete(req) {
      if (!config.roles[req.role]) throw new GatewayError("bad_request", `unknown role ${String(req.role)}`);
      if (!req.tenantId || !Array.isArray(req.messages) || req.messages.length === 0) throw new GatewayError("bad_request", "tenantId and messages are required");
      if (req.messages.some((m) => SECRET_PATTERNS.some((re) => re.test(m.content)))) {
        throw new GatewayError("secret_in_prompt", "prompt matches a secret pattern; refused (§14)");
      }
      if (req.schema) assertSupportedSchema(req.schema.schema);
      const toolsStripped = WORKER_ROLES.has(req.role) && (req.tools?.length ?? 0) > 0;
      const callIds: string[] = [];
      let messages = [...req.messages];
      const maxAttempts = req.schema ? 2 : 1;
      let errors: string[] = [];
      for (let n = 1; n <= maxAttempts; n++) {
        const t0 = Date.now();
        const { reply, p } = await attempt(req, messages, n, callIds);
        const latencyMs = Date.now() - t0;
        if (!req.schema) {
          callIds.push(await serial(() => withTenant(client, req.tenantId, () => record(req, p, { outcome: "ok", attempt: n, latencyMs, toolsStripped, reply }), "tamam_app")));
          return { ok: true, content: reply.content, callIds, provider: p.id, model: p.model };
        }
        const v = parseAndValidate(req.schema.schema, reply.content);
        callIds.push(await serial(() => withTenant(client, req.tenantId, () =>
          record(req, p, { outcome: v.ok ? "ok" : "schema_invalid", attempt: n, latencyMs, toolsStripped, reply, schemaOk: v.ok }), "tamam_app")));
        if (v.ok) return { ok: true, content: reply.content, json: v.value, callIds, provider: p.id, model: p.model };
        errors = v.errors;
        messages = [...messages, { role: "assistant", content: reply.content },
          { role: "user", content: `That reply did not match the required JSON Schema (${errors.slice(0, 5).join("; ")}). Reply again with one corrected JSON object only.` }];
      }
      return { ok: false, reason: "schema_invalid", errors, callIds };
    },
    async setHalt(tenantId, provider, engaged, by, reason) {
      await serial(() => withTenant(client, tenantId, async () => {
        await client.query(
          `INSERT INTO rt.model_halt (tenant_id, provider, engaged, reason, set_by, set_at) VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (tenant_id, provider) DO UPDATE SET engaged = EXCLUDED.engaged, reason = EXCLUDED.reason, set_by = EXCLUDED.set_by, set_at = EXCLUDED.set_at`,
          [tenantId, provider, engaged, reason ?? null, by, now()]);
        if (tenantId !== "*") {
          await append(client, {
            tenantId, component: COMPONENT, eventType: engaged ? "model.halted" : "model.resumed", actorIdentity: by, env: opts.env,
            sim: opts.sim ?? false, correlation: { hlt: newCorrelationId("hlt") }, payload: { provider, reason: reason ?? null }, ts: now(),
          });
        }
      }, "tamam_app"));
    },
    async setCap(tenantId, scope, limitUsd) {
      await serial(async () => {
        await client.query(
          `INSERT INTO rt.caps (tenant_id, scope, limit_usd, "window") VALUES ($1,$2,$3,$4)
           ON CONFLICT (tenant_id, scope, "window") DO UPDATE SET limit_usd = EXCLUDED.limit_usd`,
          [tenantId, scope, limitUsd, scope === "tenant" ? "day" : "session"]);
      });
    },
  };
}
