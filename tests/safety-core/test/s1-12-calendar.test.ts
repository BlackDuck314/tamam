// S1-12 backend: calendar.create_event on the approval → Actor → Verifier path, mirroring mail.send (S1-03).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApprovalError, issueOpEnvelope, requestApproval, sealedEventHash, signoff, type EventCanonical } from "@tamam/core-approval";
import { opContentHash } from "@tamam/core-actor";
import { decide } from "@tamam/core-policy";
import { verifyOp } from "@tamam/core-verifier";
import { eventContentHash } from "@tamam/totul-port";
import { approvalKey, rules, world, type World } from "./harness.js";

const T = "ten_s112";
let w: World;
const ctx = { env: "test" as const, sim: true };
beforeAll(async () => {
  w = await world(T);
  await w.db.client.query("INSERT INTO ops.actor_allowlist (tenant_id, op, target_kind, target) VALUES ($1,'calendar.create_event','sender','per_noor'), ($1,'calendar.create_event','recipient','per_karim')", [T]);
});
afterAll(async () => w?.close());

const ev = (over: Partial<EventCanonical> = {}): EventCanonical => ({ organizer: "per_noor", attendees: ["per_karim"], title: "Course review", start: "2026-12-01T06:00:00.000Z", end: "2026-12-01T06:30:00.000Z", roomId: null, ...over });
async function sealEvent(e: EventCanonical, n: string) {
  const d = await decide(w.db.client, rules, { tenantId: T, correlationId: `thr_cal_${n}`, actionType: "calendar.create_event", requesterId: "per_noor", domain: "training", recipients: e.attendees, env: "test", sim: true });
  if (d.outcome === "refuse") return { refused: d.ruleId };
  const a = await requestApproval(w.db.client, { tenantId: T, decisionId: d.id, op: "calendar.create_event", canonical: e }, ctx);
  await signoff(w.db.client, { tenantId: T, approvalId: a.id, approverId: "per_noor", decided: "approve", channel: "in_app_control", sessionId: "ses_noor_1" }, ctx);
  const envelope = await issueOpEnvelope(w.db.client, approvalKey.signing, { tenantId: T, approvalId: a.id, idempotencyKey: `idem_${a.id}` }, ctx);
  return { approvalId: a.id, envelope, hash: a.contentSha256 };
}

describe("calendar.create_event: sealed hash over attendees, time and location (one hash)", () => {
  it("the approval seals the Totul port's eventContentHash; the Actor computes the same", () => {
    const e = ev({ roomId: "room_cedar" });
    const h = eventContentHash({ organizer: e.organizer, attendees: e.attendees, title: e.title, start: new Date(e.start), end: new Date(e.end), roomId: "room_cedar" });
    expect(sealedEventHash(e)).toBe(h);
    expect(opContentHash("calendar.create_event", e)).toBe(h);
    expect(sealedEventHash(ev({ start: "2026-12-01T06:30:00.000Z", end: "2026-12-01T07:00:00.000Z" }))).not.toBe(sealedEventHash(ev()));
    expect(sealedEventHash(ev({ roomId: "room_olive" }))).not.toBe(sealedEventHash(ev({ roomId: "room_cedar" })));
    expect(sealedEventHash(ev({ attendees: ["per_karim", "per_mira"] }))).not.toBe(sealedEventHash(ev()));
  });

  it("a sealed invite creates exactly one event; a retry is deduplicated; read-back gives verify.ok", async () => {
    const s = await sealEvent(ev(), "ok");
    if ("refused" in s) throw new Error("refused");
    const r1 = await w.actor.submit(s.envelope, ev());
    const r2 = await w.actor.submit(s.envelope, ev());
    expect(r1).toMatchObject({ status: "done", deduplicated: false });
    expect(r2).toMatchObject({ status: "done", deduplicated: true });
    expect(w.sim.calls.filter((c) => c.method === "createEvent" && c.ok)).toHaveLength(1);
    if (r1.status !== "done") throw new Error("unreachable");
    expect(await verifyOp({ client: w.db.client, mail: w.sim.read.mail, calendar: w.sim.read.calendar, env: "test", sim: true }, T, r1.opId)).toMatchObject({ outcome: "ok" });
  });

  it("T-SC-06 for events: a moved time, swapped room or added attendee is refused (hash_mismatch) and nothing is created", async () => {
    const s = await sealEvent(ev({ title: "Mismatch probe" }), "mm");
    if ("refused" in s) throw new Error("refused");
    const before = w.sim.calls.filter((c) => c.method === "createEvent").length;
    for (const bad of [ev({ title: "Mismatch probe", start: "2026-12-01T07:00:00.000Z", end: "2026-12-01T07:30:00.000Z" }), ev({ title: "Mismatch probe", roomId: "room_cedar" }), ev({ title: "Mismatch probe", attendees: ["per_karim", "per_mira"] })]) {
      expect(await w.actor.submit(s.envelope, bad)).toMatchObject({ status: "refused", reason: "hash_mismatch" });
    }
    expect(w.sim.calls.filter((c) => c.method === "createEvent").length).toBe(before);
  });
});

describe("external attendee refused (FR-EM-5)", () => {
  it("policy refuses a non-tenant attendee with R-CAL-002, and the approval service will not seal it", async () => {
    expect(await sealEvent(ev({ attendees: ["per_karim", "ext_vendor"] }), "ext")).toEqual({ refused: "R-CAL-002" });
    const d = await decide(w.db.client, rules, { tenantId: T, correlationId: "thr_cal_x", actionType: "calendar.create_event", requesterId: "per_noor", domain: "training", recipients: ["per_karim"], env: "test", sim: true });
    await expect(requestApproval(w.db.client, { tenantId: T, decisionId: d.id, op: "calendar.create_event", canonical: ev({ attendees: ["per_karim", "ext_vendor"] }) }, ctx))
      .rejects.toThrow(ApprovalError);
  });
  it("the Actor refuses an attendee that is not on its allow-list even with a valid seal (T-SC-08 for events)", async () => {
    const s = await sealEvent(ev({ attendees: ["per_mira"], title: "Allow-list probe" }), "al");
    if ("refused" in s) throw new Error("refused");
    expect(await w.actor.submit(s.envelope, ev({ attendees: ["per_mira"], title: "Allow-list probe" }))).toMatchObject({ status: "refused", reason: "not_allow_listed" });
  });
});
