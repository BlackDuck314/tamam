/**
 * @tamam/completion — signed completion tokens + endpoint (S1-15; FR-BP-6, FR-AU-10, NFR-SEC-4, §8.4).
 *
 * Token: base64url(JCS({jti, tenant, run_id, person_id, course_version, exp})) + "." + base64url(HMAC-SHA256(key, first part)).
 * Issued per joiner into the invite link and recorded in `ops.completion_tokens`. The public endpoint accepts a POST
 * of `{t}`. It checks the MAC (constant time), the expiry, and that the jti exists with `used_at IS NULL`. Single use
 * is enforced by an atomic UPDATE. On success it emits `course.completed`; anything else gets a 400 plus
 * `completion.rejected`. Each outcome is audited in the same transaction as its state change.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { append, newCorrelationId, type AuditEnv } from "@tamam/audit";
import { canonicalize } from "@tamam/canonical";
import { withTenant } from "@tamam/db";
import type pg from "pg";

export const COMPONENT = "completion" as const;
export const IDENTITY = "system:completion" as const;
/** Default token lifetime (§8.4: 120 days; A-7 default pending Dante). */
export const DEFAULT_TTL_MS = 120 * 86_400_000;

export interface TokenClaims { jti: string; tenant: string; run_id: string; person_id: string; course_version: string; exp: number }
export type Rejection = "malformed" | "bad_signature" | "expired" | "unknown" | "replayed";

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const mac = (key: Uint8Array, body: string) => createHmac("sha256", key).update(body).digest();

/** Sign claims. `key` is the per-course-version HMAC key (vault `core/completion/hmac`, ADR-113). */
export function signToken(key: Uint8Array, claims: TokenClaims): string {
  const body = b64(canonicalize(claims));
  return `${body}.${b64(mac(key, body))}`;
}

/** Stateless check: shape, MAC, expiry. Single use needs the DB (`redeem`). */
export function verifyToken(key: Uint8Array, token: unknown, now = new Date()): { ok: true; claims: TokenClaims } | { ok: false; reason: Rejection } {
  if (typeof token !== "string" || token.length > 2048) return { ok: false, reason: "malformed" };
  const parts = token.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]!) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1]!)) return { ok: false, reason: "malformed" };
  const [body, sig] = parts as [string, string];
  if (!timingSafeEqual(mac(key, body), Buffer.from(sig, "base64url"))) return { ok: false, reason: "bad_signature" };
  let claims: TokenClaims;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, reason: "malformed" };
    claims = parsed as TokenClaims;
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const strs = [claims.jti, claims.tenant, claims.run_id, claims.person_id, claims.course_version];
  if (!strs.every((s) => typeof s === "string" && s.length > 0) || typeof claims.exp !== "number") return { ok: false, reason: "malformed" };
  if (claims.exp * 1000 <= now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true, claims };
}

/** The invite link the flow runtime puts in the joiner's mail (§8.4): `<course-site>/?t=<token>`. */
export function inviteLink(courseSiteUrl: string, token: string): string {
  const u = new URL(courseSiteUrl);
  u.searchParams.set("t", token);
  return u.toString();
}

export interface CompletionCtx { client: pg.ClientBase; key: Uint8Array; env: AuditEnv; sim?: boolean; now?: () => Date }

/** Issue a token for one joiner in one flow run and record its jti (called by the flow runtime when building the invite). */
export async function issueToken(ctx: CompletionCtx, input: { tenantId: string; runId: string; personId: string; courseVersion: string; ttlMs?: number }): Promise<string> {
  const now = ctx.now?.() ?? new Date();
  const claims: TokenClaims = {
    jti: `cjt_${randomBytes(12).toString("hex")}`, tenant: input.tenantId, run_id: input.runId, person_id: input.personId,
    course_version: input.courseVersion, exp: Math.floor((now.getTime() + (input.ttlMs ?? DEFAULT_TTL_MS)) / 1000),
  };
  await withTenant(ctx.client, input.tenantId, async () => {
    await ctx.client.query(
      `INSERT INTO ops.completion_tokens (jti, tenant_id, run_id, person_id, course_version, exp, issued_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [claims.jti, claims.tenant, claims.run_id, claims.person_id, claims.course_version, new Date(claims.exp * 1000), now]);
    await append(ctx.client, { tenantId: input.tenantId, component: COMPONENT, eventType: "completion.token_issued", actorIdentity: IDENTITY, env: ctx.env,
      sim: ctx.sim ?? false, ts: now, correlation: { run: input.runId }, payload: { jti: claims.jti, person_id: input.personId, course_version: input.courseVersion, exp: claims.exp } });
  }, "tamam_app");
  return signToken(ctx.key, claims);
}

export type RedeemResult = { ok: true; claims: TokenClaims } | { ok: false; reason: Rejection };

/** Verify and consume a token. Every outcome is audited; rejections land on the `_public` chain if the tenant is unknown. */
export async function redeem(ctx: CompletionCtx, token: unknown): Promise<RedeemResult> {
  const now = ctx.now?.() ?? new Date();
  const v = verifyToken(ctx.key, token, now);
  const c = ctx.client;
  const reject = async (tenant: string, reason: Rejection, jti: string | null): Promise<RedeemResult> => {
    await withTenant(c, tenant, () => append(c, { tenantId: tenant, component: COMPONENT, eventType: "completion.rejected", actorIdentity: IDENTITY, env: ctx.env,
      sim: ctx.sim ?? false, ts: now, correlation: { req: newCorrelationId("req") }, payload: { reason, jti } }), "tamam_app");
    return { ok: false, reason };
  };
  if (!v.ok) return reject("_public", v.reason, null);
  const cl = v.claims;
  return withTenant(c, cl.tenant, async () => {
    // Atomic single use: only one concurrent redeemer can flip used_at.
    const u = await c.query<{ run_id: string; person_id: string; course_version: string }>(
      `UPDATE ops.completion_tokens SET used_at = $2 WHERE jti = $1 AND tenant_id = $3 AND used_at IS NULL AND exp > $2
       RETURNING run_id, person_id, course_version`, [cl.jti, now, cl.tenant]);
    const row = u.rows[0];
    if (!row || row.run_id !== cl.run_id || row.person_id !== cl.person_id || row.course_version !== cl.course_version) {
      if (row) throw new Error("completion token claims do not match their record"); // MAC was valid: key misuse; roll back
      const known = await c.query("SELECT 1 FROM ops.completion_tokens WHERE jti = $1 AND tenant_id = $2", [cl.jti, cl.tenant]);
      const reason: Rejection = known.rowCount ? "replayed" : "unknown";
      await append(c, { tenantId: cl.tenant, component: COMPONENT, eventType: "completion.rejected", actorIdentity: IDENTITY, env: ctx.env,
        sim: ctx.sim ?? false, ts: now, correlation: { run: cl.run_id }, payload: { reason, jti: cl.jti } });
      return { ok: false, reason } as RedeemResult;
    }
    await append(c, { tenantId: cl.tenant, component: COMPONENT, eventType: "course.completed", actorIdentity: IDENTITY, env: ctx.env,
      sim: ctx.sim ?? false, ts: now, correlation: { run: cl.run_id },
      payload: { jti: cl.jti, person_id: cl.person_id, course_version: cl.course_version } });
    return { ok: true, claims: cl } as RedeemResult;
  }, "tamam_app");
}

/**
 * Node request handler for `POST /c/complete` (body `{"t": "..."}`, ≤ 4 KiB, JSON or form-encoded).
 * 204 on success, 400 on any rejection (no detail leaked to the caller; the reason is in the audit log).
 */
export function completionHandler(ctx: CompletionCtx, opts: { pool?: pg.Pool } = {}): (req: IncomingMessage, res: ServerResponse) => void {
  // One pg client runs one transaction at a time: with a pool each request gets its own connection, otherwise requests
  // on the shared client are serialised.
  let chain: Promise<unknown> = Promise.resolve();
  const run = (t: unknown): Promise<RedeemResult> => {
    if (opts.pool) {
      return opts.pool.connect().then((client) => redeem({ ...ctx, client }, t).finally(() => client.release()));
    }
    const next = chain.then(() => redeem(ctx, t));
    chain = next.catch(() => undefined);
    return next;
  };
  return (req, res) => {
    if (req.method !== "POST" || req.url?.split("?")[0] !== "/c/complete") {
      res.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (d: Buffer) => {
      size += d.length;
      if (size > 4096) req.destroy();
      else chunks.push(d);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let t: unknown;
      try {
        t = (req.headers["content-type"] ?? "").startsWith("application/x-www-form-urlencoded")
          ? new URLSearchParams(raw).get("t") : (JSON.parse(raw) as { t?: unknown }).t;
      } catch {
        t = undefined;
      }
      run(t).then(
        (r) => res.writeHead(r.ok ? 204 : 400, { "cache-control": "no-store" }).end(),
        () => res.writeHead(500).end(),
      );
    });
  };
}
