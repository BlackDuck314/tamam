import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contentHash, generateSigningKey, signEnvelope, trustedFromSigning, verifyEnvelope } from "../src/seal.js";

const approval = generateSigningKey("svc:core-approval", "apv-k1");
const flowGate = generateSigningKey("svc:flow-gate", "flow-k1");
const trusted = [approval.trusted, flowGate.trusted];
const payload = { op_id: "op_1", approval_id: "apv_1", payload_sha256: "ab".repeat(32), idempotency_key: "idem_1", exp: 1_900_000_000 };

describe("Ed25519 envelope", () => {
  it("round-trips sign/verify and reports the issuer", () => {
    const env = signEnvelope(approval.signing, payload);
    expect(env.sig).toMatch(/^[A-Za-z0-9_-]{86}$/);
    expect(verifyEnvelope(env, trusted)).toEqual({ ok: true, payload, iss: "svc:core-approval", kid: "apv-k1" });
  });
  it("is independent of payload key order (signature is over JCS)", () => {
    const env = signEnvelope(approval.signing, payload);
    const reordered = { ...env, payload: Object.fromEntries(Object.entries(payload).reverse()) };
    expect(verifyEnvelope(reordered, trusted).ok).toBe(true);
  });
  it("rejects a tampered payload, a swapped signature and a re-labelled issuer", () => {
    const env = signEnvelope(approval.signing, payload);
    expect(verifyEnvelope({ ...env, payload: { ...payload, payload_sha256: "cd".repeat(32) } }, trusted)).toEqual({ ok: false, reason: "bad_signature" });
    const other = signEnvelope(flowGate.signing, payload);
    expect(verifyEnvelope({ ...env, sig: other.sig }, trusted)).toEqual({ ok: false, reason: "bad_signature" });
    expect(verifyEnvelope({ ...env, iss: "svc:flow-gate" }, trusted)).toEqual({ ok: false, reason: "issuer_mismatch" });
  });
  it("fails closed on unknown keys and malformed input", () => {
    const rogue = generateSigningKey("svc:core-approval", "apv-k1");
    expect(verifyEnvelope(signEnvelope(rogue.signing, payload), trusted)).toEqual({ ok: false, reason: "bad_signature" });
    const stranger = generateSigningKey("svc:mcp", "mcp-k1");
    expect(verifyEnvelope(signEnvelope(stranger.signing, payload), trusted)).toEqual({ ok: false, reason: "unknown_key" });
    for (const bad of [null, "x", {}, { alg: "HS256", kid: "apv-k1", iss: "svc:core-approval", payload, sig: "" }, { alg: "Ed25519", kid: "apv-k1", iss: "svc:core-approval", payload: [], sig: "" }])
      expect(verifyEnvelope(bad, trusted)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyEnvelope({ ...signEnvelope(approval.signing, payload), sig: "AA" }, trusted)).toEqual({ ok: false, reason: "bad_signature" });
  });
  it("derives the trusted key from a signing key (vault loading path)", () => {
    const { privateKey } = generateKeyPairSync("ed25519");
    const s = { kid: "k", iss: "svc:core-approval", privateKey };
    expect(verifyEnvelope(signEnvelope(s, payload), [trustedFromSigning(s)]).ok).toBe(true);
  });
  it("contentHash is SHA-256 over JCS", () => {
    expect(contentHash({ b: 1, a: 2 })).toBe(contentHash({ a: 2, b: 1 }));
    expect(contentHash({ a: 2, b: 1 })).toBe("d3626ac30a87e6f7a6428233b3c68299976865fa5508e4267c5415c76af7a772");
  });
});
