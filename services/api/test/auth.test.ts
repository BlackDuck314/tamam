/** S1-08 authN: Cloudflare Access and OIDC verifiers with locally generated keys; dev-local refused in pilot; session cookie. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import {
  AuthError, cloudflareAccess, createAuthenticator, devLocal, oidc, remoteJwks, sessionCodec, staticJwks, SESSION_TTL_MS,
} from "../src/index.js";
import { CF_AUD, CF_ISSUER, ecKey, hs256Confusion, nowSec, OIDC_CLIENT, OIDC_ISSUER, rsaKey, signJwt } from "./keys.js";

const cfKey = rsaKey("cf-1");
const cf = cloudflareAccess({ teamIssuer: CF_ISSUER, audience: CF_AUD, keys: staticJwks([cfKey.jwk]) });
const cfClaims = (over: Record<string, unknown> = {}) => ({ iss: CF_ISSUER, aud: [CF_AUD], sub: "cf-sub-1", email: "Noor.Haddad@example.test", iat: nowSec(), exp: nowSec() + 600, ...over });
const hdr = (t: string) => ({ "cf-access-jwt-assertion": t });

describe("Cloudflare Access verifier", () => {
  it("accepts a valid assertion (header or CF_Authorization cookie) and lower-cases the email", async () => {
    const t = signJwt(cfKey, cfClaims());
    expect(await cf.authenticate(hdr(t))).toEqual({ method: "cloudflare_access", email: "noor.haddad@example.test", subject: "cf-sub-1", issuer: CF_ISSUER });
    expect(await cf.authenticate({ cookie: `a=b; CF_Authorization=${t}` })).toMatchObject({ email: "noor.haddad@example.test" });
    expect(await cf.authenticate({})).toBeNull();
  });
  it.each([
    ["wrong audience", cfClaims({ aud: ["other-app"] }), /audience/],
    ["wrong issuer", cfClaims({ iss: "https://other.cloudflareaccess.invalid" }), /issuer/],
    ["expired", cfClaims({ exp: nowSec() - 120 }), /expired/],
    ["not yet valid", cfClaims({ nbf: nowSec() + 600 }), /not_yet_valid/],
    ["no exp", cfClaims({ exp: undefined }), /exp required/],
    ["no email", cfClaims({ email: undefined }), /no email/],
  ])("rejects %s", async (_n, claims, re) => {
    await expect(cf.authenticate(hdr(signJwt(cfKey, claims)))).rejects.toThrow(re);
  });
  it("rejects a token signed by another key, a tampered payload, alg none and HS256 alg confusion", async () => {
    const other = rsaKey("cf-1");
    await expect(cf.authenticate(hdr(signJwt(other, cfClaims())))).rejects.toThrow(/bad_signature/);
    const [h, , s] = signJwt(cfKey, cfClaims()).split(".");
    const forged = Buffer.from(JSON.stringify(cfClaims({ email: "karim.mansour@example.test" }))).toString("base64url");
    await expect(cf.authenticate(hdr(`${h}.${forged}.${s}`))).rejects.toThrow(/bad_signature/);
    const none = `${Buffer.from('{"alg":"none","kid":"cf-1"}').toString("base64url")}.${Buffer.from(JSON.stringify(cfClaims())).toString("base64url")}.`;
    await expect(cf.authenticate(hdr(none))).rejects.toThrow(/alg/);
    await expect(cf.authenticate(hdr(hs256Confusion(cfKey, cfClaims())))).rejects.toThrow(/alg/);
    await expect(cf.authenticate(hdr(signJwt(cfKey, cfClaims(), { kid: "unknown" })))).rejects.toThrow(/unknown_key/);
    await expect(cf.authenticate(hdr("not.a.jwt!"))).rejects.toThrow(/malformed/);
  });
});

describe("OIDC verifier (Totul SSO stand-in)", () => {
  const ec = ecKey("idp-ec-1");
  const v = oidc({ issuer: OIDC_ISSUER, clientId: OIDC_CLIENT, keys: staticJwks([ec.jwk]) });
  const idt = (over: Record<string, unknown> = {}) => signJwt(ec, { iss: OIDC_ISSUER, aud: OIDC_CLIENT, sub: "u-123", email: "karim.mansour@example.test", email_verified: true, nonce: "n-abc", iat: nowSec(), exp: nowSec() + 300, ...over });
  it("verifies an ES256 ID token with the login nonce", async () => {
    expect(await v.verifyIdToken(idt(), "n-abc")).toEqual({ method: "oidc", email: "karim.mansour@example.test", subject: "u-123", issuer: OIDC_ISSUER });
  });
  it("rejects nonce mismatch, unverified email, wrong client id, wrong key type", async () => {
    await expect(v.verifyIdToken(idt(), "n-other")).rejects.toThrow(/nonce/);
    await expect(v.verifyIdToken(idt({ email_verified: false }), "n-abc")).rejects.toThrow(/not verified/);
    await expect(v.verifyIdToken(idt({ aud: "someone-else" }), "n-abc")).rejects.toThrow(/audience/);
    const rsaWithEcKid = rsaKey("idp-ec-1");
    await expect(v.verifyIdToken(signJwt(rsaWithEcKid, { iss: OIDC_ISSUER, aud: OIDC_CLIENT, email: "x@example.test", nonce: "n-abc", exp: nowSec() + 60 }), "n-abc")).rejects.toThrow(/unknown_key/);
  });
  it("accepts a bearer ID token and fetches a rotated RS256 key from a (local) JWKS endpoint", async () => {
    const k1 = rsaKey("rot-1");
    const k2 = rsaKey("rot-2");
    let served = [k1.jwk];
    let fetches = 0;
    const srv = createServer((_q, r) => { fetches++; r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ keys: served })); });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    try {
      const keys = remoteJwks(`http://127.0.0.1:${(srv.address() as AddressInfo).port}/jwks`);
      const rv = oidc({ issuer: OIDC_ISSUER, clientId: OIDC_CLIENT, keys });
      const tok = (k: typeof k1) => signJwt(k, { iss: OIDC_ISSUER, aud: OIDC_CLIENT, sub: "s", email: "noor.haddad@example.test", exp: nowSec() + 60 });
      expect(await rv.authenticate({ authorization: `Bearer ${tok(k1)}` })).toMatchObject({ email: "noor.haddad@example.test" });
      expect(await rv.authenticate({ authorization: `Bearer ${tok(k1)}` })).toMatchObject({ method: "oidc" });
      expect(fetches).toBe(1);
      served = [k2.jwk];
      expect(await rv.authenticate({ authorization: `Bearer ${tok(k2)}` })).toMatchObject({ method: "oidc" });
      expect(fetches).toBe(2);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });
});

describe("dev-local auth is refused in pilot mode", () => {
  it("throws for pilot, works for dev/sandbox/test", async () => {
    expect(() => devLocal("pilot")).toThrow(AuthError);
    expect(() => createAuthenticator("pilot", { kind: "dev_local" })).toThrow(/refused in pilot/);
    expect(createAuthenticator("pilot", { kind: "cloudflare_access", config: { teamIssuer: CF_ISSUER, audience: CF_AUD, keys: staticJwks([]) } }).method).toBe("cloudflare_access");
    for (const m of ["dev", "sandbox", "test"] as const) {
      expect(await devLocal(m).authenticate({ "x-tamam-dev-user": "noor.haddad@example.test" })).toMatchObject({ method: "dev_local", email: "noor.haddad@example.test" });
    }
  });
});

describe("session cookie", () => {
  const key = Buffer.alloc(32, 7);
  it("round-trips, is HttpOnly/Secure/SameSite=Strict, rejects tampering and expires after 12 h", () => {
    let t = Date.parse("2026-12-01T08:00:00Z");
    const c = sessionCodec(key, () => t);
    const { session, cookie } = c.issue({ tenantId: "ten_x", personId: "per_noor", email: "noor.haddad@example.test", method: "oidc" });
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Strict; Max-Age=43200$/);
    const value = cookie.split(";")[0]!;
    expect(c.read(value)).toEqual(session);
    const [body, sig] = value.split("=")[1]!.split(".");
    const forged = Buffer.from(JSON.stringify({ ...session, personId: "per_karim" })).toString("base64url");
    expect(c.read(`tamam_session=${forged}.${sig}`)).toBeNull();
    expect(sessionCodec(Buffer.alloc(32, 8), () => t).read(`tamam_session=${body}.${sig}`)).toBeNull();
    t += SESSION_TTL_MS + 1;
    expect(c.read(value)).toBeNull();
    expect(() => sessionCodec(Buffer.alloc(8))).toThrow(/32 bytes/);
  });
});
