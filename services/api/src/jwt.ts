/**
 * Minimal JWS/JWT verification and EdDSA signing on node:crypto (no dependency). Algorithms: RS256, ES256, EdDSA.
 * `none` and HMAC algorithms are refused (alg-confusion), the key is chosen by `kid` and must match the alg family.
 */
import { createPublicKey, sign, verify, type JsonWebKey, type KeyObject } from "node:crypto";

export type JwtAlg = "RS256" | "ES256" | "EdDSA";
export interface Jwk extends JsonWebKey { kid?: string; alg?: string; use?: string }
export interface JwtClaims { [k: string]: unknown; iss?: string; sub?: string; aud?: string | string[]; exp?: number; nbf?: number; iat?: number; jti?: string }

export class JwtError extends Error {
  constructor(readonly reason: "malformed" | "alg" | "unknown_key" | "bad_signature" | "expired" | "not_yet_valid" | "issuer" | "audience" | "claims", message?: string) {
    super(message ?? reason);
    this.name = "JwtError";
  }
}

export const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const unb64u = (s: string) => Buffer.from(s, "base64url");

/** Source of verification keys: static JWKS, or a fetched-and-cached JWKS (see `remoteJwks`). */
export interface KeySource { get(kid: string | undefined): Promise<Jwk | undefined> }

export function staticJwks(keys: Jwk[]): KeySource {
  return { get: (kid) => Promise.resolve(kid === undefined && keys.length === 1 ? keys[0] : keys.find((k) => k.kid === kid)) };
}

/** JWKS fetched from a URL (resolved from config/vault by the caller), cached for `ttlMs`, refetched once on unknown kid. */
export function remoteJwks(url: string, opts: { ttlMs?: number; fetchImpl?: typeof fetch; now?: () => number } = {}): KeySource {
  const f = opts.fetchImpl ?? fetch;
  const now = opts.now ?? Date.now;
  let cache: { at: number; keys: Jwk[] } | null = null;
  const load = async () => {
    const res = await f(url);
    if (!res.ok) throw new JwtError("unknown_key", `jwks fetch failed: ${res.status}`);
    cache = { at: now(), keys: ((await res.json()) as { keys: Jwk[] }).keys };
    return cache.keys;
  };
  return {
    async get(kid) {
      let keys = cache && now() - cache.at < (opts.ttlMs ?? 3600_000) ? cache.keys : await load();
      let k = keys.find((x) => x.kid === kid);
      if (!k) { keys = await load(); k = keys.find((x) => x.kid === kid); }
      return k;
    },
  };
}

const FAMILY: Record<JwtAlg, string> = { RS256: "RSA", ES256: "EC", EdDSA: "OKP" };

export interface VerifyOptions { keys: KeySource; algs: JwtAlg[]; issuer: string; audience: string; nowSec?: number; skewSec?: number }

export async function verifyJwt(token: string, o: VerifyOptions): Promise<JwtClaims> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]*$/.test(p))) throw new JwtError("malformed");
  let header: { alg?: string; kid?: string; typ?: string };
  let claims: JwtClaims;
  try {
    header = JSON.parse(unb64u(parts[0]!).toString("utf8")) as typeof header;
    claims = JSON.parse(unb64u(parts[1]!).toString("utf8")) as JwtClaims;
  } catch {
    throw new JwtError("malformed");
  }
  if (!claims || typeof claims !== "object") throw new JwtError("malformed");
  const alg = header.alg as JwtAlg;
  if (!o.algs.includes(alg)) throw new JwtError("alg", `alg ${String(header.alg)} not allowed`);
  const jwk = await o.keys.get(header.kid);
  if (!jwk || jwk.kty !== FAMILY[alg] || (jwk.alg && jwk.alg !== alg)) throw new JwtError("unknown_key");
  let key: KeyObject;
  try {
    key = createPublicKey({ key: jwk, format: "jwk" });
  } catch {
    throw new JwtError("unknown_key");
  }
  const data = Buffer.from(`${parts[0]}.${parts[1]}`);
  const sig = unb64u(parts[2]!);
  const ok = alg === "EdDSA" ? verify(null, data, key, sig)
    : alg === "ES256" ? verify("sha256", data, { key, dsaEncoding: "ieee-p1363" }, sig)
      : verify("sha256", data, key, sig);
  if (!ok) throw new JwtError("bad_signature");
  const now = o.nowSec ?? Math.floor(Date.now() / 1000);
  const skew = o.skewSec ?? 60;
  if (typeof claims.exp !== "number") throw new JwtError("claims", "exp required");
  if (now - skew >= claims.exp) throw new JwtError("expired");
  if (typeof claims.nbf === "number" && now + skew < claims.nbf) throw new JwtError("not_yet_valid");
  if (claims.iss !== o.issuer) throw new JwtError("issuer");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(o.audience)) throw new JwtError("audience");
  return claims;
}

/** Sign a compact EdDSA JWT (approval links). */
export function signJwtEdDSA(privateKey: KeyObject, kid: string, claims: JwtClaims): string {
  const h = b64u(JSON.stringify({ alg: "EdDSA", typ: "JWT", kid }));
  const p = b64u(JSON.stringify(claims));
  return `${h}.${p}.${b64u(sign(null, Buffer.from(`${h}.${p}`), privateKey))}`;
}
