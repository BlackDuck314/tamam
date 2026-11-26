// S1-15 / T-BP-06: signed, single-use, expiring completion tokens; the endpoint rejects unsigned/replayed/expired and
// a valid post emits course.completed.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { readEvents, verifyChain } from "@tamam/audit";
import { completionHandler, inviteLink, issueToken, redeem, signToken, verifyToken, type CompletionCtx } from "@tamam/completion";
import { joiners } from "@tamam/db";
import { fixture, world, type World } from "./harness.js";

const T = "ten_s115";
// Test-only HMAC keys (in production: vault `core/completion/hmac`, per course version, ADR-113).
const KEY = Buffer.from("completion-test-key-0123456789abcdef");
const OTHER_KEY = Buffer.from("some-other-test-key-0123456789abcdef");
let w: World;
let ctx: CompletionCtx;
let server: Server;
let base: string;

beforeAll(async () => {
  w = await world(T);
  ctx = { client: w.db.client, key: KEY, env: "test", sim: true };
  server = createServer(completionHandler(ctx));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server?.close(r));
  await w?.close();
});

const post = (t: unknown, form = false) => fetch(`${base}/c/complete`, form
  ? { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ t: String(t) }).toString() }
  : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t }) });
const events = async (type: string) => (await readEvents(w.db.client, T)).filter((e) => e.eventType === type);
const publicRejections = async () => (await readEvents(w.db.client, "_public")).map((e) => (e.payload as { reason: string }).reason);

describe("completion tokens (FR-BP-6, T-BP-06)", () => {
  const people = joiners(fixture);

  it("invite links carry a signed per-joiner token recorded with its jti", async () => {
    expect(people.length).toBeGreaterThan(1);
    const links: string[] = [];
    for (const p of people) {
      const t = await issueToken(ctx, { tenantId: T, runId: "run_onboarding_1", personId: p.id, courseVersion: "crs_ai_basics@v1" });
      const link = inviteLink("https://course.example.test/ai-basics/", t);
      expect(new URL(link).searchParams.get("t")).toBe(t);
      const v = verifyToken(KEY, t);
      expect(v).toMatchObject({ ok: true, claims: { person_id: p.id, tenant: T, run_id: "run_onboarding_1" } });
      links.push(link);
    }
    expect(new Set(links).size).toBe(people.length);
    const { rows } = await w.db.client.query("SELECT person_id FROM ops.completion_tokens WHERE tenant_id = $1 ORDER BY person_id", [T]);
    expect(rows.map((r) => r.person_id)).toEqual(people.map((p) => p.id).sort());
  });

  it("a valid post returns 204 and emits course.completed; the same token again is rejected as replayed", async () => {
    const t = await issueToken(ctx, { tenantId: T, runId: "run_onboarding_1", personId: people[0]!.id, courseVersion: "crs_ai_basics@v2" });
    expect((await post(t)).status).toBe(204);
    const done = await events("course.completed");
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ actorIdentity: "system:completion", correlation: { run: "run_onboarding_1" }, payload: { person_id: people[0]!.id, course_version: "crs_ai_basics@v2" } });
    expect((await post(t)).status).toBe(400);
    expect((await post(t, true)).status).toBe(400);
    expect((await events("completion.rejected")).map((e) => (e.payload as { reason: string }).reason)).toEqual(["replayed", "replayed"]);
    expect(await events("course.completed")).toHaveLength(1);
    const { rows } = await w.db.client.query("SELECT used_at FROM ops.completion_tokens WHERE person_id = $1 AND course_version = 'crs_ai_basics@v2'", [people[0]!.id]);
    expect(rows[0].used_at).toBeInstanceOf(Date);
  });

  it("form-encoded posts from the course site work too", async () => {
    const t = await issueToken(ctx, { tenantId: T, runId: "run_onboarding_1", personId: people[1]!.id, courseVersion: "crs_ai_basics@v2" });
    expect((await post(t, true)).status).toBe(204);
    expect(await events("course.completed")).toHaveLength(2);
  });

  it("rejects unsigned, tampered, wrongly keyed and garbage tokens without touching the tenant", async () => {
    const t = await issueToken(ctx, { tenantId: T, runId: "run_onboarding_1", personId: people[0]!.id, courseVersion: "crs_ai_basics@v3" });
    const [body] = t.split(".") as [string, string];
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, unknown>;
    const tamperedBody = Buffer.from(JSON.stringify({ ...claims, person_id: "per_someone_else" })).toString("base64url");
    const cases: [unknown, number][] = [
      [body, 400],                                             // unsigned
      [`${body}.`, 400],                                       // empty signature
      [`${tamperedBody}.${t.split(".")[1]}`, 400],             // claims edited, old MAC
      [signToken(OTHER_KEY, claims as never), 400],            // signed with a key we do not hold
      ["not-a-token", 400], [null, 400], [42, 400],
      [`${Buffer.from("null").toString("base64url")}.${t.split(".")[1]}`, 400],
    ];
    for (const [tok, status] of cases) expect((await post(tok)).status).toBe(status);
    expect(await publicRejections()).toEqual(["malformed", "malformed", "bad_signature", "bad_signature", "malformed", "malformed", "malformed", "bad_signature"]);
    // The real token is still good (rejections did not consume it).
    expect((await post(t)).status).toBe(204);
  });

  it("rejects an expired token, and a validly signed token that was never issued", async () => {
    const t0 = Date.now();
    const short = await issueToken({ ...ctx, now: () => new Date(t0 - 10_000) }, { tenantId: T, runId: "run_onboarding_1", personId: people[0]!.id, courseVersion: "crs_ai_basics@v4", ttlMs: 5_000 });
    expect((await post(short)).status).toBe(400);
    const never = signToken(KEY, { jti: "cjt_never_issued", tenant: T, run_id: "run_onboarding_1", person_id: people[0]!.id, course_version: "crs_ai_basics@v4", exp: Math.floor(t0 / 1000) + 3600 });
    expect(await redeem(ctx, never)).toEqual({ ok: false, reason: "unknown" });
    expect(await publicRejections()).toContain("expired");
    expect((await events("completion.rejected")).map((e) => (e.payload as { reason: string }).reason)).toContain("unknown");
  });

  it("single use holds under concurrent redemption, and every outcome is in a verifying chain", async () => {
    const t = await issueToken(ctx, { tenantId: T, runId: "run_onboarding_1", personId: people[1]!.id, courseVersion: "crs_ai_basics@v5" });
    // A pooled endpoint: five truly concurrent transactions race for the same jti.
    const pool = new pg.Pool({ connectionString: w.db.url, max: 5 });
    const pooled = createServer(completionHandler(ctx, { pool }));
    await new Promise<void>((r) => pooled.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(pooled.address() as AddressInfo).port}/c/complete`;
    let statuses: number[];
    try {
      statuses = await Promise.all(Array.from({ length: 5 }, () =>
        fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t }) }).then((r) => r.status)));
    } finally {
      await new Promise((r) => pooled.close(r));
      await pool.end();
    }
    expect(statuses.filter((s) => s === 204)).toHaveLength(1);
    expect(statuses.filter((s) => s === 400)).toHaveLength(4);
    expect((await verifyChain(w.db.client, T)).ok).toBe(true);
    expect((await verifyChain(w.db.client, "_public")).ok).toBe(true);
  });
});
