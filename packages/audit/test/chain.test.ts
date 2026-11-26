// T-SC-12 (unit): chain hashing, verification and export without a database.
import { describe, expect, it } from "vitest";
import { GENESIS_HASH, computeHash, fromCsv, fromJson, toCsv, toJson, verifyEvents, type AuditEvent } from "../src/index.js";

function chain(n: number): AuditEvent[] {
  const out: AuditEvent[] = [];
  let prev = GENESIS_HASH;
  for (let seq = 1; seq <= n; seq++) {
    const e = {
      tenantId: "ten_unit", seq, ts: new Date(Date.UTC(2026, 10, 30, 9, 0, seq)).toISOString(), correlation: { thr: "thr_1", op: seq % 2 ? null : `op_${seq}` },
      component: "core-actor", eventType: seq === 1 ? "approval.sealed" : "op.executed", actorIdentity: "svc:core-actor",
      payload: { note: `step ${seq}, with "quotes", commas\nand a newline`, n: seq * 1.5 }, bodySha256: null, sim: seq % 2 === 0, env: "test" as const, prevHash: prev,
    };
    const hash = computeHash(e);
    out.push({ ...e, hash });
    prev = hash;
  }
  return out;
}

describe("hash chain", () => {
  it("links each event to the previous hash from genesis", () => {
    const c = chain(5);
    expect(c[0]!.prevHash).toBe(GENESIS_HASH);
    for (let i = 1; i < c.length; i++) expect(c[i]!.prevHash).toBe(c[i - 1]!.hash);
    expect(verifyEvents(c)).toEqual({ ok: true, count: 5, lastHash: c[4]!.hash });
  });
  it("detects an edited field", () => {
    const c = chain(5);
    c[2] = { ...c[2]!, payload: { note: "rewritten" } };
    expect(verifyEvents(c).failure).toEqual({ seq: 3, reason: "hash_mismatch" });
  });
  it("detects an edited row whose hash was recomputed (breaks the next link)", () => {
    const c = chain(5);
    const forged = { ...c[2]!, actorIdentity: "svc:attacker" };
    c[2] = { ...forged, hash: computeHash(forged) };
    expect(verifyEvents(c).failure).toEqual({ seq: 4, reason: "prev_link" });
  });
  it("detects a deleted row and a reordering", () => {
    const c = chain(5);
    expect(verifyEvents([c[0]!, c[1]!, c[3]!, c[4]!]).failure).toEqual({ seq: 3, reason: "seq_gap" });
    expect(verifyEvents([c[0]!, c[2]!, c[1]!]).ok).toBe(false);
  });
  it("detects a flipped sim flag (simulated effects cannot be relabelled real)", () => {
    const c = chain(3);
    c[1] = { ...c[1]!, sim: false };
    expect(verifyEvents(c).failure).toEqual({ seq: 2, reason: "hash_mismatch" });
  });
  it("verifies a window from an anchor", () => {
    const c = chain(6);
    expect(verifyEvents(c.slice(3), { startSeq: 4, startPrevHash: c[2]!.hash }).ok).toBe(true);
    expect(verifyEvents(c.slice(3), { startSeq: 4, startPrevHash: GENESIS_HASH }).failure?.reason).toBe("prev_link");
  });
});

describe("export", () => {
  it("JSON export round-trips and still verifies", () => {
    const c = chain(4);
    expect(verifyEvents(fromJson(toJson(c))).ok).toBe(true);
  });
  it("CSV export has the documented columns, quotes awkward values and round-trips", () => {
    const c = chain(4);
    const csv = toCsv(c);
    expect(csv.split("\r\n")[0]).toBe("tenant_id,seq,ts,correlation,component,event_type,actor_identity,payload,body_sha256,sim,env,prev_hash,hash");
    expect(csv).toContain('"{""n"":1.5,""note"":""step 1, with \\""quotes\\"", commas\\nand a newline""}"');
    const back = fromCsv(csv);
    expect(back).toEqual(c);
    expect(verifyEvents(back).ok).toBe(true);
  });
  it("a tampered export fails verification", () => {
    const csv = toCsv(chain(3)).replace("op.executed", "op.cancelled");
    expect(verifyEvents(fromCsv(csv)).failure).toEqual({ seq: 2, reason: "hash_mismatch" });
  });
});
