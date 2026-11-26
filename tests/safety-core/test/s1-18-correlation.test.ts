// S1-18 / FR-OB-1 (T-OBS-01 slice): correlation IDs on EVERY event, asserted across services — policy, approval,
// Actor (incl. unauthenticated refusals), Verifier, reconciler, brakes, completion — and one send reconstructable from
// its thread id alone by following correlation keys across component boundaries.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORRELATION_ID, readEvents, type AuditEvent } from "@tamam/audit";
import { signEnvelope } from "@tamam/canonical/seal";
import { issueToken, redeem } from "@tamam/completion";
import { UNATTRIBUTED_TENANT } from "@tamam/core-actor";
import { engage, release } from "@tamam/core-brakes";
import { reconcileMail } from "@tamam/core-reconciler";
import { verifyMailOp } from "@tamam/core-verifier";
import { NOOR, rogueKey, world, type World } from "./harness.js";

const T = "ten_s118";
let w: World;
let thr = "";
beforeAll(async () => {
  w = await world(T);
  const c = w.db.client;
  // One legitimate send end to end: policy → approval → Actor → Verifier.
  const s = await w.sealedSend(["per_yusuf"], { subject: "Correlated invite" });
  const r = await w.actor.submit(s.envelope, s.content);
  if (r.status !== "done") throw new Error(`expected done, got ${r.status}`);
  await verifyMailOp({ client: c, mail: w.sim.read.mail, env: "test", sim: true }, T, r.opId);
  thr = (await c.query<{ correlation_id: string }>("SELECT d.correlation_id FROM ops.approvals a JOIN ops.decisions d ON d.id = a.decision_id WHERE a.id = $1", [s.approvalId])).rows[0]!.correlation_id;
  // Unauthenticated refusal (reserved chain), reconciler run, brakes on/off, completion issue/redeem/reject.
  await w.actor.submit(signEnvelope(rogueKey.signing, s.envelope.payload), s.content);
  await reconcileMail({ client: c, mail: w.sim.read.mail, env: "test", sim: true }, { tenantId: T, senders: [NOOR], since: new Date(Date.now() - 60_000) });
  await engage(c, T, "usr_it_admin", "drill", { env: "test", sim: true });
  await release(c, T, "usr_it_admin", { env: "test", sim: true });
  const key = Buffer.from("completion-s118-test-key-0123456789");
  const t = await issueToken({ client: c, key, env: "test", sim: true }, { tenantId: T, runId: "run_s118", personId: "per_yusuf", courseVersion: "crv_1" });
  await redeem({ client: c, key, env: "test", sim: true }, t);
  await redeem({ client: c, key, env: "test", sim: true }, "not-a-token");
});
afterAll(async () => w?.close());

const hasId = (e: AuditEvent) => Object.values(e.correlation).some((v) => typeof v === "string" && CORRELATION_ID.test(v));

describe("FR-OB-1: every event carries a correlation ID", () => {
  it("in the tenant chain and the reserved chains, from every component", async () => {
    const all = [...await readEvents(w.db.client, T), ...await readEvents(w.db.client, UNATTRIBUTED_TENANT), ...await readEvents(w.db.client, "_public")];
    const components = new Set(all.map((e) => e.component));
    for (const comp of ["core-policy", "core-approval", "core-actor", "core-verifier", "core-reconciler", "core-brakes", "completion"]) expect(components).toContain(comp);
    expect(all.filter((e) => !hasId(e)).map((e) => `${e.component}:${e.eventType}`)).toEqual([]);
    // ...and the same holds for every row in the database, checked by the same rule the CHECK constraint enforces.
    const { rows } = await w.db.client.query("SELECT count(*)::int AS n FROM audit.events WHERE NOT audit.correlation_has_id(correlation)");
    expect(rows[0].n).toBe(0);
  });

  it("one send is reconstructable from its thread id alone, across policy, approval, Actor and Verifier", async () => {
    const events = await readEvents(w.db.client, T);
    // Transitive closure over correlation values, starting from the thread.
    const ids = new Set([thr]);
    const picked = new Set<AuditEvent>();
    for (let grew = true; grew;) {
      grew = false;
      for (const e of events) {
        if (picked.has(e) || !Object.values(e.correlation).some((v) => typeof v === "string" && ids.has(v))) continue;
        picked.add(e);
        for (const [k, v] of Object.entries(e.correlation)) if (typeof v === "string" && ["thr", "dec", "apv", "op"].includes(k) && !ids.has(v)) { ids.add(v); grew = true; }
      }
    }
    const chain = events.filter((e) => picked.has(e)).map((e) => `${e.component}:${e.eventType}`);
    expect(chain).toEqual([
      "core-policy:policy.decided", "core-approval:approval.requested", "core-approval:approval.approved", "core-approval:approval.sealed",
      "core-approval:approval.envelope_issued", "core-actor:actor.op.accepted", "core-actor:actor.op.executing", "core-actor:actor.op.done",
      "core-verifier:verify.ok",
    ]);
    const verify = events.find((e) => e.eventType === "verify.ok")!;
    expect(verify.payload).toMatchObject({ op: "mail.send", attempt: 1 });
  });
});
