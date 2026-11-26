/**
 * AuthN abstraction (S1-08; FR-WS-8, NFR-SEC-3, ADR-115; §13). Three implementations behind one interface:
 *  - Cloudflare Access: verifies the `Cf-Access-Jwt-Assertion` header (RS256, team issuer, application AUD tag).
 *  - OIDC (Totul SSO if offered [A]): verifies an ID token (RS256/ES256; iss, aud = client id, exp, nonce).
 *  - Dev-local: trusts an `x-tamam-dev-user` email header. REFUSED in pilot mode (constructor throws).
 * Issuers, audiences and JWKS URLs are deployment config; none are in the repo.
 * PENDING-REAL: verified with locally generated keys only; the real Access team/AUD and Totul OIDC metadata come with S0-01/S0-08.
 */
import type { IncomingHttpHeaders } from "node:http";
import { verifyJwt, type JwtAlg, type KeySource } from "./jwt.js";

export type Mode = "pilot" | "sandbox" | "dev" | "test";
export interface Identity { method: "cloudflare_access" | "oidc" | "dev_local"; email: string; subject: string; issuer: string }

export interface Authenticator {
  readonly method: Identity["method"];
  authenticate(headers: IncomingHttpHeaders): Promise<Identity | null>;
}

export class AuthError extends Error {
  constructor(readonly reason: string) {
    super(`authentication failed: ${reason}`);
    this.name = "AuthError";
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+$/;

function cookie(headers: IncomingHttpHeaders, name: string): string | undefined {
  for (const part of (headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

export interface CloudflareAccessConfig { teamIssuer: string; audience: string; keys: KeySource; now?: () => number }

/** Cloudflare Access in front of the app hostname: every request carries a signed assertion. */
export function cloudflareAccess(c: CloudflareAccessConfig): Authenticator {
  return {
    method: "cloudflare_access",
    async authenticate(headers) {
      const raw = headers["cf-access-jwt-assertion"];
      const token = (Array.isArray(raw) ? raw[0] : raw) ?? cookie(headers, "CF_Authorization");
      if (!token) return null;
      const claims = await verifyJwt(token, {
        keys: c.keys, algs: ["RS256"], issuer: c.teamIssuer, audience: c.audience,
        ...(c.now ? { nowSec: Math.floor(c.now() / 1000) } : {}),
      }).catch((e: Error) => { throw new AuthError(`cloudflare_access: ${e.message}`); });
      if (typeof claims["email"] !== "string" || !EMAIL.test(claims["email"])) throw new AuthError("cloudflare_access: no email claim");
      return { method: "cloudflare_access", email: claims["email"].toLowerCase(), subject: String(claims.sub ?? ""), issuer: c.teamIssuer };
    },
  };
}

export interface OidcConfig { issuer: string; clientId: string; keys: KeySource; algs?: JwtAlg[]; now?: () => number }

export interface OidcVerifier extends Authenticator {
  /** Verify an ID token from the code exchange; `nonce` is the value stored with the login state. */
  verifyIdToken(idToken: string, nonce: string): Promise<Identity>;
}

/**
 * OIDC: the callback exchanges the code for an ID token (exchange itself is PENDING-REAL), `verifyIdToken` checks it,
 * then the api issues its own session cookie. `authenticate` accepts `Authorization: Bearer <id_token>` for API clients
 * that do not use nonces (nonce is then not checked; the token must still be fresh and for our client id).
 */
export function oidc(c: OidcConfig): OidcVerifier {
  const verifyOpts = () => ({ keys: c.keys, algs: c.algs ?? (["RS256", "ES256"] as JwtAlg[]), issuer: c.issuer, audience: c.clientId,
    ...(c.now ? { nowSec: Math.floor(c.now() / 1000) } : {}) });
  const toIdentity = (claims: Record<string, unknown>): Identity => {
    if (typeof claims["email"] !== "string" || !EMAIL.test(claims["email"])) throw new AuthError("oidc: no email claim");
    if (claims["email_verified"] === false) throw new AuthError("oidc: email not verified");
    return { method: "oidc", email: claims["email"].toLowerCase(), subject: String(claims["sub"] ?? ""), issuer: c.issuer };
  };
  return {
    method: "oidc",
    async verifyIdToken(idToken, nonce) {
      const claims = await verifyJwt(idToken, verifyOpts()).catch((e: Error) => { throw new AuthError(`oidc: ${e.message}`); });
      if (!nonce || claims["nonce"] !== nonce) throw new AuthError("oidc: nonce mismatch");
      return toIdentity(claims);
    },
    async authenticate(headers) {
      const m = /^Bearer (.+)$/.exec(headers.authorization ?? "");
      if (!m) return null;
      const claims = await verifyJwt(m[1]!, verifyOpts()).catch((e: Error) => { throw new AuthError(`oidc: ${e.message}`); });
      return toIdentity(claims);
    },
  };
}

/** Dev-only: trusts a header. Throws in pilot mode, so a pilot deployment cannot be configured with it. */
export function devLocal(mode: Mode): Authenticator {
  if (mode === "pilot") throw new AuthError("dev-local auth is refused in pilot mode");
  return {
    method: "dev_local",
    authenticate(headers) {
      const raw = headers["x-tamam-dev-user"];
      const email = Array.isArray(raw) ? raw[0] : raw;
      if (!email) return Promise.resolve(null);
      if (!EMAIL.test(email)) return Promise.reject(new AuthError("dev_local: bad email"));
      return Promise.resolve({ method: "dev_local", email: email.toLowerCase(), subject: email.toLowerCase(), issuer: "dev-local" });
    },
  };
}

export type AuthConfig =
  | { kind: "cloudflare_access"; config: CloudflareAccessConfig }
  | { kind: "oidc"; config: OidcConfig }
  | { kind: "dev_local" };

/** Build the authenticator for a deployment mode. Pilot accepts only Cloudflare Access or OIDC. */
export function createAuthenticator(mode: Mode, cfg: AuthConfig): Authenticator {
  if (cfg.kind === "dev_local") return devLocal(mode);
  return cfg.kind === "oidc" ? oidc(cfg.config) : cloudflareAccess(cfg.config);
}
