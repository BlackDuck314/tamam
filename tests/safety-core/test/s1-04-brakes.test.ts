// S1-04: kill switch (FR-SC-10, INV-6, AC-5). Engage holds queued and new ops within 5 s (measured), SSE banner stub,
// release resumes in order, audit events.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { readEvents, verifyChain } from "@tamam/audit";
import { createActor, type SubmitResult } from "@tamam/core-actor";
import { BrakesFeed, engage, release, sseFrame, state } from "@tamam/core-brakes";
import { NOOR, approvalKey, world, type World } from "./harness.js";

const T = "ten_s104";
let w: World;
let admin: pg.Client; // the IT admin's control path uses its own connection, as the api would
beforeAll(async () => {
  w = await world(T);
  admin = new pg.Client({ connectionString: w.db.url });
  await admin.connect();
});
afterAll(async () => {
  await admin?.end();
  await w?.close();
});

const opStates = async (ids: string[]) => (await w.db.client.query<{ id: string; state: string }>(
  "SELECT id, state FROM ops.actor_ops WHERE id = ANY($1) ORDER BY seq", [ids])).rows;
const queue = async (n: number, label: string) => {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const s = await w.sealedSend(["per_yusuf"], { subject: `${label} ${i}` });
    const r = await w.actor.submit(s.envelope, s.content, { defer: true });
    if (r.status !== "queued") throw new Error(`expected queued, got ${r.status}`);
    ids.push(r.opId);
  }
  return ids;
};
const sentSubjects = async () => (await w.sim.read.mail.listSentBy(NOOR, new Date(0))).map((h) => h.subject);

describe("brakes engage holds queued and new ops (INV-6)", () => {
  it("holds every queued op and every new op; nothing is sent while engaged", async () => {
    const queued = await queue(3, "Queued");
    const sentBefore = (await sentSubjects()).length;
    const { held, state: s } = await engage(admin, T, "usr_lina", "suspicious send", { env: "test", sim: true });
    expect(held).toEqual(queued);
    expect(s).toMatchObject({ engaged: true, by: "usr_lina", reason: "suspicious send" });
    expect((await opStates(queued)).map((r) => r.state)).toEqual(["held", "held", "held"]);
    // A worker draining now executes nothing.
    expect(await w.actor.drain(T)).toEqual([]);
    // A brand-new op is accepted (recorded) but held at its pre-execute check.
    const fresh = await w.sealedSend(["per_yusuf"], { subject: "New while engaged" });
    const r = await w.actor.submit(fresh.envelope, fresh.content);
    expect(r).toMatchObject({ status: "held" });
    expect((await sentSubjects()).length).toBe(sentBefore);
  });

  it("release resumes held ops in their original order, and audits engage/hold/release", async () => {
    const heldIds = (await w.db.client.query<{ id: string }>("SELECT id FROM ops.actor_ops WHERE tenant_id = $1 AND state = 'held' ORDER BY seq", [T])).rows.map((r) => r.id);
    expect(heldIds).toHaveLength(4);
    const { resumed, state: s } = await release(admin, T, "usr_lina", { env: "test", sim: true });
    expect(resumed).toEqual(heldIds);
    expect(s.engaged).toBe(false);
    const results = await w.actor.drain(T);
    expect(results.map((x) => x.status)).toEqual(["done", "done", "done", "done"]);
    expect(results.map((x) => (x as { opId: string }).opId)).toEqual(heldIds);
    expect(await sentSubjects()).toEqual(expect.arrayContaining(["Queued 0", "Queued 1", "Queued 2", "New while engaged"]));
    const ordered = (await sentSubjects()).filter((x) => x.startsWith("Queued") || x === "New while engaged");
    expect(ordered).toEqual(["Queued 0", "Queued 1", "Queued 2", "New while engaged"]);
    const types = (await readEvents(w.db.client, T)).map((e) => e.eventType);
    expect(types).toContain("brakes.engaged");
    expect(types).toContain("brakes.released");
    expect(types.filter((t) => t === "actor.op.held").length).toBeGreaterThanOrEqual(4);
    expect((await verifyChain(w.db.client, T)).ok).toBe(true);
    // Releasing when not engaged is a no-op (no extra audit event).
    const n = types.length;
    expect((await release(admin, T, "usr_lina", { env: "test" })).resumed).toEqual([]);
    expect((await readEvents(w.db.client, T)).length).toBe(n);
  });
});

describe("engage latency under load (AC-5: within 5 s, measured)", () => {
  it("a worker that is busy sending stops within 5 s of engage, and no send starts after engage commits", async () => {
    const ids = await queue(30, "Load");
    // Slow Totul: every send takes 40 ms, so the worker is mid-queue when the admin engages.
    const starts: number[] = [];
    const slow = { ...w.sim.write, mail: { send: async (...a: Parameters<typeof w.sim.write.mail.send>) => {
      starts.push(Date.now());
      await new Promise((r) => setTimeout(r, 40));
      return w.sim.write.mail.send(...a);
    } } };
    const workerClient = new pg.Client({ connectionString: w.db.url });
    await workerClient.connect();
    try {
      const worker = createActor({ client: workerClient, totul: slow, trusted: [approvalKey.trusted], env: "test", sim: true });
      const running: Promise<SubmitResult[]> = worker.drain(T);
      while (starts.length < 3) await new Promise((r) => setTimeout(r, 5));
      const t0 = Date.now();
      const { held } = await engage(admin, T, "usr_lina", "load test", { env: "test", sim: true });
      const committed = Date.now();
      const results = await running;
      const stopped = Date.now();
      const engageMs = committed - t0;
      const stopMs = stopped - t0;
      console.log(`[S1-04] engage committed in ${engageMs} ms; worker stopped ${stopMs} ms after engage; ${held.length} ops held; ${results.filter((r) => r.status === "done").length} sent before engage`);
      expect(engageMs).toBeLessThan(5_000);
      expect(stopMs).toBeLessThan(5_000);
      expect(held.length).toBeGreaterThan(0);
      expect(starts.filter((s) => s > committed)).toEqual([]);
      const states = (await opStates(ids)).map((r) => r.state);
      expect(states.every((s) => s === "done" || s === "held")).toBe(true);
      expect(states.indexOf("held")).toBe(states.filter((s) => s === "done").length); // done prefix, then held: order kept
    } finally {
      await workerClient.end();
    }
    await release(admin, T, "usr_lina", { env: "test", sim: true });
    const rest = await w.actor.drain(T);
    expect(rest.every((r) => r.status === "done")).toBe(true);
  });
});

describe("SSE banner stub", () => {
  it("BrakesFeed emits a text/event-stream frame for engage and release within 5 s", async () => {
    const feed = await BrakesFeed.open(w.db.url);
    try {
      const frames: string[] = [];
      feed.on("frame", (f: string) => frames.push(f));
      const t0 = Date.now();
      await engage(admin, T, "usr_lina", "banner test", { env: "test" });
      while (frames.length < 1 && Date.now() - t0 < 5_000) await new Promise((r) => setTimeout(r, 10));
      expect(Date.now() - t0).toBeLessThan(5_000);
      await release(admin, T, "usr_lina", { env: "test" });
      while (frames.length < 2 && Date.now() - t0 < 5_000) await new Promise((r) => setTimeout(r, 10));
      expect(frames).toEqual([sseFrame({ tenantId: T, engaged: true }), sseFrame({ tenantId: T, engaged: false })]);
      expect(frames[0]).toBe(`event: brakes\ndata: {"tenantId":"${T}","engaged":true}\n\n`);
      expect((await state(admin, T)).engaged).toBe(false);
    } finally {
      await feed.close();
    }
  });
});
