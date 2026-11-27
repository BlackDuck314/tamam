// S1-12 / S1-25: composer + scheduling assistant on Postgres + TotulSim; recipients from the brain service, drafts from the model gateway (fake provider).
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { readEvents } from "@tamam/audit";
import { eventContentHash, mailContentHash } from "@tamam/totul-port";
import { composerWorld, type ComposerWorld } from "./world.js";

let w: ComposerWorld;
let base: string;
beforeAll(async () => {
  w = await composerWorld(inject("pgUrl"), "ten_s112");
  base = w.base;
});
afterAll(async () => { await w?.close(); });
const db = { get client() { return w.db.client; } };
const sb = { get sim() { return w.sim; } };

const get = async (p: string) => { const r = await fetch(`${base}${p}`); return { status: r.status, json: await r.json() as Record<string, unknown> & unknown[] }; };
const post = async (p: string, b: unknown) => { const r = await fetch(`${base}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, json: await r.json() as Record<string, unknown> }; };

describe("recipients only via the brain picker (INV-2, FR-EM-1)", () => {
  it("the picker resolves people; typed addresses and unknown ids are refused before policy", async () => {
    const r = await get("/people?q=kar");
    expect((r.json as unknown as { id: string; name: string }[]).map((p) => p.id)).toContain("per_karim");
    expect((await get("/people?q=karim.mansour%40example.test")).json).toEqual([]);
    expect((await post("/mail", { to: ["karim.mansour@example.test"], subject: "x", body: "y" })).status).toBe(400);
    expect((await post("/mail", { to: ["per_outsider"], subject: "x", body: "y" })).status).toBe(422);
    expect((await post("/event", { attendees: ["someone@elsewhere.test"], title: "x", start: "2026-12-01T06:00:00.000Z", end: "2026-12-01T06:30:00.000Z" })).status).toBe(400);
    expect(await db.client.query("SELECT 1 FROM ops.approvals")).toMatchObject({ rowCount: 0 });
  });
});

describe("draft → seal → send → verified (FR-EM-2, INV-1)", () => {
  it("Tam drafts the body (stub drafter port); Send seals the FINAL edited content and is verified by read-back", async () => {
    const draft = (await post("/draft", { to: ["per_karim"], topic: "New-joiner AI course" })).json as { subject: string; body: string; by: string };
    expect(draft).toMatchObject({ by: "tam", subject: "New-joiner AI course: approach for your review" });
    // The draft came through the gateway's composer role; the prompt carried names and titles, never addresses.
    const prompt = JSON.stringify(w.model.seen.at(-1)!.body["messages"]);
    expect(prompt).toContain("Karim Mansour (Head of People and Learning)");
    expect(prompt).not.toContain("@example.test");
    expect(draft.body).toMatch(/^Hi Karim,/);
    const edited = `${draft.body}\n\nP.S. Edited by Noor.`;
    // E8-S2: an attachment can only be a deck export by id; a name or a bare hash is refused before anything is sealed.
    expect((await post("/mail", { to: ["per_karim"], subject: draft.subject, body: edited, attachment: { name: "deck-v0.2.pdf" } })).status).toBe(422);
    expect((await post("/mail", { to: ["per_karim"], subject: draft.subject, body: edited, attachment: { exportId: "dex_0000000000000000" } })).status).toBe(404);
    const prep = await post("/mail", { to: ["per_karim"], subject: draft.subject, body: edited });
    expect(prep.status).toBe(201);
    const view = prep.json as { id: string; contentSha256: string; recipients: string[]; effect: string; policy: { ruleId: string }; approvers: { name: string }[] };
    expect(view).toMatchObject({ effect: "Send 1 email to 1 internal recipient", recipients: ["karim.mansour@example.test"], policy: { ruleId: "R-MAIL-001" }, approvers: [{ name: "Noor Haddad (you)" }] });
    expect(view.contentSha256).toBe(mailContentHash({ from: "noor.haddad@example.test", to: ["karim.mansour@example.test"], cc: [], subject: draft.subject, body: edited }));
    const done = (await post(`/approvals/${view.id}/approve`, {})).json;
    expect(done).toMatchObject({ status: "done", verify: "ok" });
    const sent = await sb.sim.read.mail.listSentBy("noor.haddad@example.test", new Date(0));
    expect(sent).toHaveLength(1);
    expect((await sb.sim.read.mail.getSentItem({ kind: "mail", id: sent[0]!.id }))!.body).toBe(edited);
    // A second press is not a second send.
    expect((await post(`/approvals/${view.id}/approve`, {})).status).toBe(409);
    expect(await sb.sim.read.mail.listSentBy("noor.haddad@example.test", new Date(0))).toHaveLength(1);
  });
});

describe("scheduling assistant: 3 conflict-free slots → Send invite creates one verified event (FR-EM-3/4)", () => {
  it("finds 3 slots for Noor + Karim from TotulSim free/busy and books one, verified", async () => {
    const s = (await get("/slots?with=per_karim")).json as unknown as { people: { id: string; busy: { start: string; end: string }[] }[]; slots: { start: string; end: string; label: string }[] };
    expect(s.people.map((p) => p.id)).toEqual(["per_noor", "per_karim"]);
    expect(s.slots).toHaveLength(3);
    for (const slot of s.slots) for (const p of s.people) for (const b of p.busy) expect(slot.start < b.end && slot.end > b.start).toBe(false);
    expect(s.slots[0]!.label).toBe("Tue 1 Dec 10:00");
    const prep = await post("/event", { attendees: ["per_karim"], title: "New-joiner AI course: approach review", start: s.slots[0]!.start, end: s.slots[0]!.end, roomId: null });
    expect(prep.status).toBe(201);
    const view = prep.json as { id: string; contentSha256: string; verb: string; facts: { label: string; value: string }[] };
    expect(view.verb).toBe("Send invite");
    expect(view.facts).toEqual([{ label: "When", value: "Tue 1 Dec 10:00–10:30" }, { label: "Where", value: "Video call (tenant default)" }]);
    expect(view.contentSha256).toBe(eventContentHash({ organizer: "per_noor", attendees: ["per_karim"], title: "New-joiner AI course: approach review", start: new Date(s.slots[0]!.start), end: new Date(s.slots[0]!.end) }));
    const done = (await post(`/approvals/${view.id}/approve`, {})).json as { status: string; verify: string; externalRef: string };
    expect(done).toMatchObject({ status: "done", verify: "ok" });
    const ev = await sb.sim.read.calendar.getEvent({ kind: "event", id: done.externalRef });
    expect(ev).toMatchObject({ organizer: "per_noor", attendees: ["per_karim"] });
    expect(sb.sim.calls.filter((c) => c.method === "createEvent" && c.ok)).toHaveLength(1);
    // The booked slot is now busy, so it is no longer offered.
    const again = (await get("/slots?with=per_karim")).json as unknown as { slots: { label: string }[] };
    expect(again.slots.map((x) => x.label)).not.toContain("Tue 1 Dec 10:00");
    const types = (await readEvents(db.client, "ten_s112")).filter((e) => e.correlation["apv"] === view.id).map((e) => e.eventType);
    expect(types).toEqual(["approval.requested", "approval.approved", "approval.sealed", "approval.envelope_issued", "actor.op.accepted", "actor.op.executing", "actor.op.done", "verify.ok"]);
  });
});

describe("drafter behind the model gateway (S1-25)", () => {
  it("a draft that fails the schema twice is 'needs human' (502), not invented text", async () => {
    w.model.queue.unshift("not json", JSON.stringify({ subject: "x" }));
    const r = await post("/draft", { to: ["per_karim"], topic: "New-joiner AI course" });
    expect(r.status).toBe(502);
    expect(String(r.json["error"])).toMatch(/write this one yourself/);
    const [call] = (await db.client.query("SELECT role, outcome FROM rt.llm_calls ORDER BY at DESC LIMIT 1")).rows as { role: string; outcome: string }[];
    expect(call).toMatchObject({ role: "composer", outcome: "schema_invalid" });
  });
});
