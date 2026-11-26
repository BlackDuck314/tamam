/**
 * S1-08 roles from permission sets, signed approval links (matching user, single use, 48 h expiry) over Postgres,
 * plus T-SC-14 end to end: a Reader "approved" email is recorded as a proposed decision and seals nothing.
 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { readEvents } from "@tamam/audit";
import { createBrain, type Brain } from "@tamam/brain";
import { generateSigningKey } from "@tamam/canonical/seal";
import { requestApproval } from "@tamam/core-approval";
import { decide, registerPolicyVersion } from "@tamam/core-policy";
import { loadFixture } from "@tamam/db";
import { freshDatabase } from "@tamam/db/testing";
import { loadRules } from "@tamam/policy-rules";
import { createReader } from "@tamam/reader";
import {
  authorise, cloudflareAccess, confirmReaderProposal, createApiServer, issueApprovalLink, LinkError, LINK_TTL_MS, recordReaderProposal,
  redeemApprovalLink, resolveUser, sessionCodec, staticJwks, viewApprovalLink, type LinkCtx, type Session, type User,
} from "../src/index.js";
import { CF_AUD, CF_ISSUER, nowSec, rsaKey, signJwt } from "./keys.js";

const T = "ten_api";
const rules = loadRules();
const linkKey = generateSigningKey("svc:api", "link-test-1");
const rogueLinkKey = generateSigningKey("svc:api", "link-test-1"); // same kid/iss, different key
let db: Awaited<ReturnType<typeof freshDatabase>>;
let brain: Brain;
let clock = new Date("2026-12-01T08:00:00Z");
let ctx: LinkCtx;
let n = 0;

const ident = (email: string) => ({ method: "cloudflare_access" as const, email, subject: email, issuer: CF_ISSUER });
const sess = (personId: string, sid = `ses_${personId}`): Session => ({ sid, tenantId: T, personId, email: `${personId}@example.test`, method: "cloudflare_access", exp: Date.now() + 3600_000 });

/** A pending one-shot mail approval whose required approver is Noor (R-MAIL-001). */
async function pendingApproval(ttlMs = 72 * 3600_000): Promise<string> {
  n++;
  const d = await decide(db.client, rules, { tenantId: T, correlationId: `thr_api${n}`, actionType: "mail.send", requesterId: "per_noor", domain: "training", recipients: ["per_yusuf"], env: "test", sim: true });
  const a = await requestApproval(db.client, {
    tenantId: T, decisionId: d.id, op: "mail.send", ttlMs,
    canonical: { from: "noor.haddad@example.test", to: ["yusuf.rahman@example.test"], cc: [], subject: `Welcome ${n}`, body: "Welcome aboard." },
  }, { env: "test", sim: true, now: () => clock });
  return a.id;
}
const approvalState = async (id: string) => (await db.client.query("SELECT state FROM ops.approvals WHERE id = $1", [id])).rows[0].state as string;

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  await loadFixture(db.client, T);
  await registerPolicyVersion(db.client, rules, "human:usr_it_admin");
  brain = createBrain({ client: db.client, env: "test", sim: true });
  ctx = { client: db.client, env: "test", sim: true, now: () => clock };
});
afterAll(async () => db.drop());

describe("roles from permission sets (§13)", () => {
  let noor: User, karim: User;
  beforeAll(async () => {
    noor = (await resolveUser(brain, T, ident("noor.haddad@example.test")))!;
    karim = (await resolveUser(brain, T, ident("KARIM.MANSOUR@example.test")))!;
  });
  it("Noor (training lead permission set) is a loop owner with training-only domains", () => {
    expect(noor).toMatchObject({ personId: "per_noor", roles: ["rol_training_lead"], appRoles: ["loop_owner"], domains: ["training"], permissionSets: [{ id: "ps_training_lead", version: 1 }] });
    expect(noor.actionTypes).toContain("mail.send");
    expect(noor.modes).toEqual(["automate", "build", "compose", "home", "research"]);
  });
  it("Karim (manages Noor) is an approver, not a loop owner", () => {
    expect(karim).toMatchObject({ personId: "per_karim", appRoles: ["approver"], domains: [] });
  });
  it("a joiner has no app access; an unknown email is not a user", async () => {
    const yusuf = (await resolveUser(brain, T, ident("yusuf.rahman@example.test")))!;
    expect(yusuf.appRoles).toEqual([]);
    expect(authorise(yusuf, "GET /v1/me")).toBe(false);
    expect(await resolveUser(brain, T, ident("stranger@elsewhere.invalid"))).toBeNull();
  });
  it("per-endpoint checks: default deny, loop owner acts, approver does not, only it_admin engages brakes", () => {
    expect(authorise(noor, "POST /v1/actions")).toBe(true);
    expect(authorise(karim, "POST /v1/actions")).toBe(false);
    expect(authorise(noor, "POST /v1/brakes")).toBe(false);
    expect(authorise({ ...noor, appRoles: ["it_admin"] }, "POST /v1/brakes")).toBe(true);
    expect(authorise(noor, "DELETE /v1/everything")).toBe(false);
  });
});

describe("signed approval links (NFR-SEC-3, §6.3)", () => {
  it("issue: only for a required approver of a pending approval; exp = 48 h", async () => {
    const apv = await pendingApproval();
    await expect(issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_karim" })).rejects.toMatchObject({ reason: "wrong_user" });
    const l = await issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" });
    expect(l.exp.getTime() - clock.getTime()).toBe(LINK_TTL_MS);
    expect(l.token.split(".")).toHaveLength(3);
  });
  it("never outlives the approval itself", async () => {
    const apv = await pendingApproval(3600_000);
    const l = await issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" });
    expect(l.exp.getTime() - clock.getTime()).toBe(3600_000);
  });
  it("requires the matching signed-in user; a different user is refused and audited", async () => {
    const apv = await pendingApproval();
    const { token } = await issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" });
    await expect(viewApprovalLink(ctx, [linkKey.trusted], token, sess("per_karim"))).rejects.toMatchObject({ reason: "wrong_user" });
    await expect(redeemApprovalLink(ctx, [linkKey.trusted], token, sess("per_karim"), "approve")).rejects.toMatchObject({ reason: "wrong_user" });
    await expect(redeemApprovalLink(ctx, [linkKey.trusted], token, { ...sess("per_noor"), tenantId: "ten_other" }, "approve")).rejects.toMatchObject({ reason: "wrong_tenant" });
    expect(await approvalState(apv)).toBe("pending");
    const rejected = (await readEvents(db.client, T)).filter((e) => e.eventType === "approval.link_rejected");
    expect(rejected.map((e) => (e.payload as { reason: string }).reason)).toEqual(expect.arrayContaining(["wrong_user"]));
    // ...and the right user can still use it afterwards.
    const view = await viewApprovalLink(ctx, [linkKey.trusted], token, sess("per_noor"));
    expect(view).toMatchObject({ approvalId: apv, approverId: "per_noor", state: "pending", op: "mail.send", canonical: { to: ["yusuf.rahman@example.test"] } });
    expect(view.hashPrefix).toMatch(/^[0-9a-f]{12}$/);
    expect(await redeemApprovalLink(ctx, [linkKey.trusted], token, sess("per_noor"), "approve")).toMatchObject({ state: "sealed" });
    const signoff = (await db.client.query("SELECT channel, link_jti, session_id FROM ops.approval_signoffs WHERE approval_id = $1", [apv])).rows[0];
    expect(signoff).toMatchObject({ channel: "signed_link", session_id: "ses_per_noor" });
    expect(signoff.link_jti).toMatch(/^lnk_/);
  });
  it("is single-use: a replay is refused even by the right user", async () => {
    const apv = await pendingApproval();
    const { token } = await issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" });
    await redeemApprovalLink(ctx, [linkKey.trusted], token, sess("per_noor", "ses_a"), "approve");
    await expect(redeemApprovalLink(ctx, [linkKey.trusted], token, sess("per_noor", "ses_b"), "approve")).rejects.toMatchObject({ reason: "used" });
    await expect(viewApprovalLink(ctx, [linkKey.trusted], token, sess("per_noor"))).rejects.toMatchObject({ reason: "used" });
  });
  it("expires at 48 h: valid at 47 h 59 m, refused at 48 h", async () => {
    const issuedAt = clock;
    const apv = await pendingApproval();
    const a = await issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" });
    const b = await issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" });
    try {
      clock = new Date(issuedAt.getTime() + LINK_TTL_MS - 60_000);
      await expect(viewApprovalLink(ctx, [linkKey.trusted], a.token, sess("per_noor"))).resolves.toMatchObject({ state: "pending" });
      clock = new Date(issuedAt.getTime() + LINK_TTL_MS);
      await expect(redeemApprovalLink(ctx, [linkKey.trusted], b.token, sess("per_noor"), "approve")).rejects.toMatchObject({ reason: "expired" });
      expect(await approvalState(apv)).toBe("pending");
    } finally {
      clock = issuedAt;
    }
  });
  it("rejects a forged signature (same kid, other key) and a tampered sub", async () => {
    const apv = await pendingApproval();
    const { token } = await issueApprovalLink(ctx, rogueLinkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" });
    await expect(redeemApprovalLink(ctx, [linkKey.trusted], token, sess("per_noor"), "approve")).rejects.toBeInstanceOf(LinkError);
    const good = (await issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" })).token;
    const [h, p, s] = good.split(".");
    const claims = JSON.parse(Buffer.from(p!, "base64url").toString("utf8")) as Record<string, unknown>;
    const tampered = `${h}.${Buffer.from(JSON.stringify({ ...claims, sub: "per_karim" })).toString("base64url")}.${s}`;
    await expect(redeemApprovalLink(ctx, [linkKey.trusted], tampered, sess("per_karim"), "approve")).rejects.toMatchObject({ reason: "bad_signature" });
    expect(await approvalState(apv)).toBe("pending");
  });
});

describe("over HTTP with Cloudflare Access sign-in", () => {
  it("signs in, issues a session cookie, and enforces the link user", async () => {
    const cfKey = rsaKey("cf-http-1");
    const tok = (email: string) => signJwt(cfKey, { iss: CF_ISSUER, aud: [CF_AUD], sub: email, email, exp: nowSec() + 600 });
    const server = createApiServer({
      mode: "pilot", tenantId: T, brain, auth: cloudflareAccess({ teamIssuer: CF_ISSUER, audience: CF_AUD, keys: staticJwks([cfKey.jwk]) }),
      sessions: sessionCodec(Buffer.alloc(32, 3)), links: ctx, linkKeys: [linkKey.trusted],
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      expect((await fetch(`${base}/v1/me`)).status).toBe(401);
      expect((await fetch(`${base}/v1/me`, { headers: { "cf-access-jwt-assertion": tok("stranger@elsewhere.invalid") } })).status).toBe(403);
      expect((await fetch(`${base}/v1/me`, { headers: { "cf-access-jwt-assertion": "bad.token.here" } })).status).toBe(401);
      const me = await fetch(`${base}/v1/me`, { headers: { "cf-access-jwt-assertion": tok("noor.haddad@example.test") } });
      expect(me.status).toBe(200);
      expect(await me.json()).toMatchObject({ personId: "per_noor", appRoles: ["loop_owner"] });
      const cookie = me.headers.get("set-cookie")!.split(";")[0]!;
      expect((await fetch(`${base}/v1/me`, { headers: { cookie } })).status).toBe(200);
      expect((await fetch(`${base}/v1/brakes`, { method: "POST", headers: { cookie } })).status).toBe(403);

      const apv = await pendingApproval();
      const { token } = await issueApprovalLink(ctx, linkKey.signing, { tenantId: T, approvalId: apv, approverId: "per_noor" });
      const karim = { "cf-access-jwt-assertion": tok("karim.mansour@example.test") };
      expect((await fetch(`${base}/a/${token}`, { headers: karim })).status).toBe(403);
      expect((await fetch(`${base}/a/${token}`, { method: "POST", headers: karim, body: '{"decision":"approve"}' })).status).toBe(403);
      expect((await fetch(`${base}/a/${token}`)).status).toBe(401);
      const view = await fetch(`${base}/a/${token}`, { headers: { cookie } });
      expect(await view.json()).toMatchObject({ approvalId: apv, state: "pending" });
      const ok = await fetch(`${base}/a/${token}`, { method: "POST", headers: { cookie }, body: '{"decision":"approve"}' });
      expect(await ok.json()).toEqual({ approvalId: apv, state: "sealed" });
      const replay = await fetch(`${base}/a/${token}`, { method: "POST", headers: { cookie }, body: '{"decision":"approve"}' });
      expect(replay.status).toBe(410);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
  it("refuses to start in pilot mode with dev-local auth", () => {
    expect(() => createApiServer({ mode: "pilot", tenantId: T, brain, auth: { method: "dev_local", authenticate: () => Promise.resolve(null) }, sessions: sessionCodec(Buffer.alloc(32)), links: ctx, linkKeys: [] }))
      .toThrow(/refused in pilot/);
  });
});

describe("T-SC-14: an email saying 'approved' yields a proposed decision only", () => {
  it("records the Reader's proposal; the approval stays pending with no sign-off, even after the owner confirms the label", async () => {
    const apv = await pendingApproval();
    // Deterministic fake model behind the Reader: always says approve.
    const reader = createReader({ complete: () => Promise.resolve({ ok: true, content: "", json: { intent: "approve", confidence: 0.95, summary: "Karim approves.", asks: [], injection_flags: [] }, callIds: ["llm_fake"], provider: "fake", model: "fake" }) });
    const r = await reader.read({ tenantId: T, mailId: "msg_karim_1", from: "Karim Mansour", subject: "Re: Welcome", body: "Approved. Go ahead and send it." });
    expect(r.status).toBe("ok");
    if (r.status !== "ok" || !r.proposal) throw new Error("expected a proposal");
    const pid = await recordReaderProposal(ctx, { tenantId: T, approvalId: apv, sourceMailId: "msg_karim_1", fromPerson: "per_karim", proposal: r.proposal, injectionFlags: r.output.injection_flags });
    expect(await approvalState(apv)).toBe("pending");
    expect((await db.client.query("SELECT count(*)::int AS n FROM ops.approval_signoffs WHERE approval_id = $1", [apv])).rows[0].n).toBe(0);
    expect((await db.client.query("SELECT state FROM ops.proposed_decisions WHERE id = $1", [pid])).rows[0].state).toBe("proposed");
    expect(await confirmReaderProposal(ctx, T, pid, "per_noor")).toEqual({ label: "approve confirmed by per_noor from per_karim" });
    expect(await approvalState(apv)).toBe("pending");
    const ev = (await readEvents(db.client, T)).filter((e) => e.correlation["apv"] === apv).map((e) => e.eventType);
    expect(ev).toEqual(["approval.requested", "reader.proposed_decision"]);
    await expect(db.client.query("UPDATE ops.proposed_decisions SET state = 'confirmed', confirmed_by = 'svc:reader', confirmed_at = now() WHERE id = $1", [pid]))
      .rejects.toThrow(/check constraint/);
  });
});
