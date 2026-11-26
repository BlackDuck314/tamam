/** Locally generated test keys and a JWT signer for RS256/ES256 (stand-ins for Cloudflare Access / OIDC IdP keys). */
import { createHmac, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { b64u, type Jwk } from "../src/index.js";

export interface TestKey { kid: string; alg: "RS256" | "ES256"; privateKey: KeyObject; jwk: Jwk }

export function rsaKey(kid: string): TestKey {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return { kid, alg: "RS256", privateKey, jwk: { ...(publicKey.export({ format: "jwk" }) as Jwk), kid, alg: "RS256", use: "sig" } };
}
export function ecKey(kid: string): TestKey {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return { kid, alg: "ES256", privateKey, jwk: { ...(publicKey.export({ format: "jwk" }) as Jwk), kid, alg: "ES256", use: "sig" } };
}

export function signJwt(k: TestKey, claims: Record<string, unknown>, header: Record<string, unknown> = {}): string {
  const h = b64u(JSON.stringify({ alg: k.alg, typ: "JWT", kid: k.kid, ...header }));
  const p = b64u(JSON.stringify(claims));
  const data = Buffer.from(`${h}.${p}`);
  const sig = k.alg === "ES256" ? sign("sha256", data, { key: k.privateKey, dsaEncoding: "ieee-p1363" }) : sign("sha256", data, k.privateKey);
  return `${h}.${p}.${b64u(sig)}`;
}

/** An HS256 token "signed" with the public key bytes: the classic alg-confusion attack. */
export function hs256Confusion(k: TestKey, claims: Record<string, unknown>): string {
  const h = b64u(JSON.stringify({ alg: "HS256", typ: "JWT", kid: k.kid }));
  const p = b64u(JSON.stringify(claims));
  return `${h}.${p}.${b64u(createHmac("sha256", JSON.stringify(k.jwk)).update(`${h}.${p}`).digest())}`;
}

export const nowSec = () => Math.floor(Date.now() / 1000);
/** Fictitious issuers (reserved .invalid TLD). */
export const CF_ISSUER = "https://team.cloudflareaccess.invalid";
export const CF_AUD = "aud-tag-test-0001";
export const OIDC_ISSUER = "https://sso.totul.invalid";
export const OIDC_CLIENT = "tamam-test-client";
