/**
 * Ed25519 signed envelopes (S1-01, FR-SC-4, ADR-112).
 *
 * An envelope carries a JSON payload plus a detached Ed25519 signature over the JCS bytes of
 * `{kid, iss, payload}`. Approval signs op envelopes with it and the Actor verifies them. Both use
 * this one implementation, so they cannot disagree on canonicalisation.
 * Keys are node KeyObjects. Production keys come from the vault (`core/approval/envelope`,
 * ADR-116), and tests generate ephemeral pairs.
 */
import { createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";
import { canonicalize, sha256Hex, type Json } from "./index.js";

export interface Envelope<P extends { [k: string]: Json } = { [k: string]: Json }> {
  alg: "Ed25519";
  /** Key id: lets the verifier pick the issuer's public key. */
  kid: string;
  /** Issuing identity, e.g. `svc:core-approval` (INV-8 caller identity). */
  iss: string;
  payload: P;
  /** base64url Ed25519 signature over JCS({kid, iss, payload}). */
  sig: string;
}

export interface SigningKey { kid: string; iss: string; privateKey: KeyObject }
export interface TrustedKey { kid: string; iss: string; publicKey: KeyObject }

export type EnvelopeFailure = "malformed" | "unknown_key" | "issuer_mismatch" | "bad_signature";
export type EnvelopeResult<P> = { ok: true; payload: P; iss: string; kid: string } | { ok: false; reason: EnvelopeFailure };

const signedBytes = (kid: string, iss: string, payload: Json) => Buffer.from(canonicalize({ kid, iss, payload }), "utf8");

export function signEnvelope<P extends { [k: string]: Json }>(key: SigningKey, payload: P): Envelope<P> {
  const sig = sign(null, signedBytes(key.kid, key.iss, payload), key.privateKey).toString("base64url");
  return { alg: "Ed25519", kid: key.kid, iss: key.iss, payload, sig };
}

/** Verify against an explicit trust list. An unknown kid, or a kid claimed by another issuer, fails closed. */
export function verifyEnvelope<P extends { [k: string]: Json }>(env: unknown, trusted: readonly TrustedKey[]): EnvelopeResult<P> {
  if (!env || typeof env !== "object") return { ok: false, reason: "malformed" };
  const e = env as Partial<Envelope>;
  if (e.alg !== "Ed25519" || typeof e.kid !== "string" || typeof e.iss !== "string" || typeof e.sig !== "string"
    || !e.payload || typeof e.payload !== "object" || Array.isArray(e.payload)) return { ok: false, reason: "malformed" };
  const key = trusted.find((k) => k.kid === e.kid);
  if (!key) return { ok: false, reason: "unknown_key" };
  if (key.iss !== e.iss) return { ok: false, reason: "issuer_mismatch" };
  let bytes: Buffer;
  try { bytes = signedBytes(e.kid, e.iss, e.payload); } catch { return { ok: false, reason: "malformed" }; }
  const sig = Buffer.from(e.sig, "base64url");
  if (sig.length !== 64 || !verify(null, bytes, key.publicKey, sig)) return { ok: false, reason: "bad_signature" };
  return { ok: true, payload: e.payload as P, iss: e.iss, kid: e.kid };
}

/** Ephemeral key pair (tests, sandbox). Production keys are loaded from the vault. */
export function generateSigningKey(iss: string, kid = `${iss}#${Date.now().toString(36)}`): { signing: SigningKey; trusted: TrustedKey } {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return { signing: { kid, iss, privateKey }, trusted: { kid, iss, publicKey } };
}

export function trustedFromSigning(k: SigningKey): TrustedKey {
  return { kid: k.kid, iss: k.iss, publicKey: createPublicKey(k.privateKey) };
}

/** Content hash an approval seals: SHA-256(JCS(payload)), lowercase hex. */
export function contentHash(payload: unknown): string {
  return sha256Hex(canonicalize(payload));
}
