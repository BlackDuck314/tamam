/**
 * Signed approval links (S1-08; NFR-SEC-3, §6.3). `/a/<jwt>`: EdDSA JWT with `sub` = approver person id, `apv`,
 * `tid`, single-use `jti`, `exp` = 48 h (never beyond the approval's own expiry). Redeeming requires a signed-in session
 * whose person equals `sub`; the jti is consumed atomically (`ops.approval_links.used_at`) before the sign-off is recorded
 * through the approval service with channel `signed_link`. Every refusal is audited as `approval.link_rejected`.
 * The page shows canonical content from the stored approval (not from model output) and the hash prefix.
 */
import { randomBytes } from "node:crypto";
import { append, newCorrelationId, type AuditEnv } from "@tamam/audit";
import type { SigningKey, TrustedKey } from "@tamam/canonical/seal";
import { signoff, type Approval } from "@tamam/core-approval";
import { withTenant } from "@tamam/db";
import type pg from "pg";
import { JwtError, signJwtEdDSA, verifyJwt, type Jwk } from "./jwt.js";
import type { Session } from "./session.js";

export const LINK_ISSUER = "svc:api" as const;
export const LINK_AUDIENCE = "tamam:approval-link" as const;
/** §6.3: 48 h [P] (A-7 default pending Dante). */
export const LINK_TTL_MS = 48 * 3600_000;

export type LinkRejection = "malformed" | "bad_signature" | "expired" | "wrong_user" | "wrong_tenant" | "used" | "unknown" | "not_pending";

export class LinkError extends Error {
  constructor(readonly reason: LinkRejection) {
    super(`approval link rejected: ${reason}`);
    this.name = "LinkError";
  }
}

export interface LinkCtx { client: pg.ClientBase; env: AuditEnv; sim?: boolean; now?: () => Date }
const clock = (c: LinkCtx) => (c.now ? c.now() : new Date());

export interface LinkView { approvalId: string; approverId: string; state: string; op: string; canonical: unknown; hashPrefix: string; expiresAt: string }

const jwkOf = (k: TrustedKey): Jwk => ({ ...(k.publicKey.export({ format: "jwk" }) as Jwk), kid: k.kid, alg: "EdDSA" });

/** Issue a link for one required approver of a pending approval. */
export async function issueApprovalLink(ctx: LinkCtx, key: SigningKey, input: { tenantId: string; approvalId: string; approverId: string }): Promise<{ token: string; jti: string; exp: Date }> {
  const { client } = ctx;
  return withTenant(client, input.tenantId, async () => {
    const r = await client.query<{ state: string; required_approvers: string[]; expires_at: Date }>(
      "SELECT state, required_approvers, expires_at FROM ops.approvals WHERE id = $1 AND tenant_id = $2", [input.approvalId, input.tenantId]);
    const a = r.rows[0];
    if (!a) throw new LinkError("unknown");
    if (a.state !== "pending") throw new LinkError("not_pending");
    if (!a.required_approvers.includes(input.approverId)) throw new LinkError("wrong_user");
    const now = clock(ctx);
    const exp = new Date(Math.min(now.getTime() + LINK_TTL_MS, a.expires_at.getTime()));
    const jti = `lnk_${randomBytes(16).toString("hex")}`;
    const token = signJwtEdDSA(key.privateKey, key.kid, {
      iss: LINK_ISSUER, aud: LINK_AUDIENCE, sub: input.approverId, apv: input.approvalId, tid: input.tenantId, jti,
      iat: Math.floor(now.getTime() / 1000), exp: Math.floor(exp.getTime() / 1000),
    });
    await client.query("INSERT INTO ops.approval_links (jti, tenant_id, approval_id, approver_id, exp, issued_at) VALUES ($1,$2,$3,$4,$5,$6)",
      [jti, input.tenantId, input.approvalId, input.approverId, exp, now]);
    await append(client, {
      tenantId: input.tenantId, component: "api", eventType: "approval.link_issued", actorIdentity: LINK_ISSUER, env: ctx.env, sim: ctx.sim ?? false, ts: now,
      correlation: { apv: input.approvalId }, payload: { approval_id: input.approvalId, approver: input.approverId, jti, exp: exp.toISOString() },
    });
    return { token, jti, exp };
  }, "tamam_app");
}

interface LinkClaims { sub: string; apv: string; tid: string; jti: string; exp: number }

async function check(ctx: LinkCtx, trusted: readonly TrustedKey[], token: string, session: Session): Promise<LinkClaims> {
  const now = clock(ctx);
  let claims: LinkClaims;
  try {
    claims = (await verifyJwt(token, {
      keys: { get: (kid) => Promise.resolve(trusted.filter((k) => k.iss === LINK_ISSUER).map(jwkOf).find((k) => k.kid === kid)) },
      algs: ["EdDSA"], issuer: LINK_ISSUER, audience: LINK_AUDIENCE, nowSec: Math.floor(now.getTime() / 1000), skewSec: 0,
    })) as unknown as LinkClaims;
  } catch (e) {
    const reason: LinkRejection = e instanceof JwtError && e.reason === "expired" ? "expired" : e instanceof JwtError && e.reason === "malformed" ? "malformed" : "bad_signature";
    throw new LinkError(reason);
  }
  if (claims.tid !== session.tenantId) throw new LinkError("wrong_tenant");
  if (claims.sub !== session.personId) throw new LinkError("wrong_user");
  return claims;
}

async function audited<T>(ctx: LinkCtx, session: Session, token: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof LinkError) {
      await withTenant(ctx.client, session.tenantId, () => append(ctx.client, {
        tenantId: session.tenantId, component: "api", eventType: "approval.link_rejected", actorIdentity: `human:${session.personId}`, env: ctx.env,
        sim: ctx.sim ?? false, ts: clock(ctx), correlation: { ses: session.sid, req: newCorrelationId("req") },
        payload: { reason: e.reason, session: session.sid, token_prefix: token.slice(-12) },
      }), "tamam_app");
    }
    throw e;
  }
}

/** GET /a/<token>: show the canonical content to the matching signed-in approver (does not consume the link). */
export function viewApprovalLink(ctx: LinkCtx, trusted: readonly TrustedKey[], token: string, session: Session): Promise<LinkView> {
  return audited(ctx, session, token, async () => {
    const c = await check(ctx, trusted, token, session);
    return withTenant(ctx.client, session.tenantId, async () => {
      const l = await ctx.client.query<{ used_at: Date | null }>("SELECT used_at FROM ops.approval_links WHERE jti = $1 AND approval_id = $2", [c.jti, c.apv]);
      if (!l.rows[0]) throw new LinkError("unknown");
      if (l.rows[0].used_at) throw new LinkError("used");
      const a = await ctx.client.query<{ state: string; op: string; canonical: unknown; content_sha256: Buffer; expires_at: Date }>(
        "SELECT state, op, canonical, content_sha256, expires_at FROM ops.approvals WHERE id = $1", [c.apv]);
      const r = a.rows[0]!;
      return { approvalId: c.apv, approverId: c.sub, state: r.state, op: r.op, canonical: r.canonical, hashPrefix: r.content_sha256.toString("hex").slice(0, 12), expiresAt: r.expires_at.toISOString() };
    }, "tamam_app");
  });
}

/** POST /a/<token>: consume the jti (single use) and record the approver's decision via the approval service. */
export function redeemApprovalLink(ctx: LinkCtx, trusted: readonly TrustedKey[], token: string, session: Session, decided: "approve" | "deny"): Promise<Approval> {
  return audited(ctx, session, token, async () => {
    const c = await check(ctx, trusted, token, session);
    const now = clock(ctx);
    await withTenant(ctx.client, session.tenantId, async () => {
      const u = await ctx.client.query(
        "UPDATE ops.approval_links SET used_at = $2, used_session = $3 WHERE jti = $1 AND approval_id = $4 AND approver_id = $5 AND used_at IS NULL AND exp > $2",
        [c.jti, now, session.sid, c.apv, c.sub]);
      if (!u.rowCount) {
        const known = await ctx.client.query("SELECT 1 FROM ops.approval_links WHERE jti = $1", [c.jti]);
        throw new LinkError(known.rowCount ? "used" : "unknown");
      }
    }, "tamam_app");
    return signoff(ctx.client, {
      tenantId: session.tenantId, approvalId: c.apv, approverId: c.sub, decided, channel: "signed_link", sessionId: session.sid, linkJti: c.jti,
    }, { env: ctx.env, sim: ctx.sim ?? false, now: () => now });
  });
}
