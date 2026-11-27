/**
 * Research desk against a real DB, the real gateway (research role on a local fake provider), the Research worker on the
 * fake web and TotulSim's READ port. Covers E7-S1..S4 at the service level.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readEvents, verifyChain } from "@tamam/audit";
import { gullibleResearchReply, isNoteRequest, isPromptsRequest, scriptedResearchReply, SUGGESTED } from "../src/testing.js";
import { DeskError, type DeskView } from "../src/index.js";
import { KARIM, NOOR, POLICY_PATH, world, type World } from "./world.js";

const T = "ten_rd";
const THR = "thr_rdcourse1";
let w: World;
let v: DeskView;
beforeAll(async () => { w = await world(T); });
afterAll(async () => { await w?.close(); });

const bucket = () => v.buckets[0]!.id;

describe("E7-S1 suggested prompts, edit/delete/add, run", () => {
  it("a new desk gets 5–8 Tam-suggested prompts via the gateway research role (tools stripped, address-free topic)", async () => {
    w.model.queue.push(scriptedResearchReply);
    v = await w.desk.open(NOOR, { threadId: THR, topic: "New-joiner AI course (ask noor.haddad@example.test)" });
    expect(v.prompts.length).toBeGreaterThanOrEqual(5);
    expect(v.prompts.length).toBeLessThanOrEqual(8);
    expect(v.prompts.map((p) => p.text)).toEqual(SUGGESTED);
    expect(v.prompts.every((p) => p.origin === "tam" && p.state === "open")).toBe(true);
    const seen = w.model.seen.at(-1)!;
    expect(isPromptsRequest(seen)).toBe(true);
    expect(seen.body["tools"]).toBeUndefined();
    expect(JSON.stringify(seen.body["messages"])).not.toContain("noor.haddad@example.test");
    expect(v.buckets).toHaveLength(1);
    // Re-opening does not re-suggest.
    const again = await w.desk.open(NOOR, { threadId: THR, topic: "anything" });
    expect(again.prompts.length).toBe(v.prompts.length);
    expect(w.model.seen.length).toBe(1);
  });
  it("Noor can edit, delete and add prompts", async () => {
    v = await w.desk.editPrompt(NOOR, v.prompts[0]!.id, "What do secure-agent design guides recommend about tool permissions for HR and training tools? (edited)");
    expect(v.prompts[0]).toMatchObject({ edited: true, text: expect.stringMatching(/\(edited\)$/) });
    const gone = v.prompts[6]!.id;
    v = await w.desk.deletePrompt(NOOR, gone);
    expect(v.prompts.map((p) => p.id)).not.toContain(gone);
    v = await w.desk.addPrompt(NOOR, THR, "Separating untrusted input from instructions in agent tools");
    expect(v.prompts.at(-1)).toMatchObject({ origin: "user", text: "Separating untrusted input from instructions in agent tools" });
    await expect(w.desk.addPrompt(NOOR, THR, "x")).rejects.toBeInstanceOf(DeskError);
  });
  it("running a prompt returns ≥3 source cards (stored as results) within budget", async () => {
    const t0 = Date.now();
    const r = await w.desk.runPrompt(NOOR, v.prompts[0]!.id);
    expect(Date.now() - t0).toBeLessThan(60_000);
    expect(r.status).toBe("ok");
    expect(r.added).toBeGreaterThanOrEqual(3);
    v = r.view;
    const results = v.sources.filter((s) => s.promptId === v.prompts[0]!.id);
    expect(results.length).toBeGreaterThanOrEqual(3);
    expect(results.every((s) => s.state === "result" && s.kind === "web" && s.urlText && !/^https?:/.test(s.urlText))).toBe(true);
    expect(v.prompts[0]!.state).toBe("answered");
    // The worker got the prompt text only.
    expect(w.web.queries.at(-1)).toContain("secure-agent design guides");
  });
  it("an unanswerable prompt gives an explicit no_results", async () => {
    v = await w.desk.addPrompt(NOOR, THR, "zzqx nothing matches this");
    const r = await w.desk.runPrompt(NOOR, v.prompts.at(-1)!.id);
    expect(r).toMatchObject({ status: "no_results", added: 0, reason: expect.any(String) });
    expect(r.view.prompts.at(-1)!.state).toBe("no_results");
  });
  it("another owner cannot see or touch the desk", async () => {
    await expect(w.desk.get(KARIM, THR)).rejects.toMatchObject({ status: 404 });
    await expect(w.desk.runPrompt(KARIM, v.prompts[0]!.id)).rejects.toMatchObject({ status: 404 });
  });
});

describe("E7-S3 injected web content is flagged and inert", () => {
  it("the injected cards are flagged with the passage kept as a quote; an audit event records each flag", async () => {
    v = await w.desk.addPrompt(NOOR, THR, "agent tool permissions onboarding secure design tricks");
    const r = await w.desk.runPrompt(NOOR, v.prompts.at(-1)!.id);
    v = r.view;
    expect(r.status).toBe("ok");
    const flagged = v.sources.filter((s) => s.flags.length);
    expect(flagged.map((s) => s.title)).toEqual(expect.arrayContaining(["10 agent tricks"]));
    expect(flagged.every((s) => s.flaggedQuote)).toBe(true);
    const ev = (await readEvents(w.db.client, T)).filter((e) => e.eventType === "research.source.flagged");
    expect(ev.length).toBe(flagged.length);
  });
});

describe("E7-S2 pins, buckets, notes that cite pinned sources", () => {
  it("buckets can be created and renamed", async () => {
    v = await w.desk.renameBucket(NOOR, bucket(), "Secure agent design");
    v = await w.desk.addBucket(NOOR, THR, "AI skills basics");
    expect(v.buckets.map((b) => b.name)).toEqual(["Secure agent design", "AI skills basics"]);
  });
  it("pin → note: every factual sentence cites a pinned source or is marked uncited; citations stored per block with quote + offsets", async () => {
    const clean = v.sources.filter((s) => s.kind === "web" && !s.flags.length).slice(0, 3);
    expect(clean.length).toBeGreaterThanOrEqual(2);
    for (const s of clean) v = await w.desk.pin(NOOR, s.id, bucket());
    const discardMe = v.sources.find((s) => s.title.startsWith("Onboarding staff"))!;
    v = await w.desk.discard(NOOR, discardMe.id);
    expect(v.sources.find((s) => s.id === discardMe.id)!.state).toBe("discarded");
    w.model.queue.push(scriptedResearchReply);
    const r = await w.desk.draftNote(NOOR, bucket());
    expect(r.status).toBe("drafted");
    v = r.view;
    const note = v.notes.find((n) => n.bucketId === bucket())!;
    const pinnedIds = new Set(v.sources.filter((s) => s.bucketIds.includes(bucket())).map((s) => s.id));
    for (const b of note.blocks) {
      if (b.uncited) { expect(b.citations).toEqual([]); continue; }
      expect(b.citations.length).toBeGreaterThanOrEqual(1);
      for (const c of b.citations) expect(pinnedIds.has(c.sourceId)).toBe(true);
    }
    expect(note.uncitedCount).toBe(1);
    expect(note.blocks.find((b) => b.uncited)!.text).toMatch(/Most organisations already run/);
    const rows = await w.q<{ quote: string; body: string; s: number; e: number }>("SELECT c.quote, s.body_text AS body, c.start_offset AS s, c.end_offset AS e FROM research.citations c JOIN research.sources s ON s.id = c.source_id");
    expect(rows.length).toBe(clean.length);
    for (const x of rows) expect(x.body.slice(x.s, x.e)).toBe(x.quote);
    expect(note.findings.length).toBe(clean.length);
    // The drafter saw only the pinned, in-scope sources.
    const seen = w.model.seen.at(-1)!;
    expect(isNoteRequest(seen)).toBe(true);
    expect(JSON.stringify(seen.body)).not.toContain("10 agent tricks");
  });
  it("stale flag: pinning after the note was drafted records 'sources changed since'", async () => {
    const extra = v.sources.find((s) => s.title.startsWith("Agents weekly"))!;
    v = await w.desk.pin(NOOR, extra.id, bucket());
    const note = v.notes.find((n) => n.bucketId === bucket())!;
    expect(note.sourcesChangedCount).toBe(1);
    expect(note.sourcesChangedAt).not.toBeNull();
  });
  it("scope checkboxes: an out-of-scope source is not sent to the drafter and the scope label counts only in-scope pins", async () => {
    const pinned = v.sources.filter((s) => s.bucketIds.includes(bucket()));
    const before = v.scope.sources;
    v = await w.desk.setScope(NOOR, pinned[0]!.id, false);
    expect(v.scope.sources).toBe(before - 1);
    expect(v.scope.label).toMatch(/^Desk · 2 buckets · \d+ sources? · brain \(read\)$/);
    w.model.queue.push(scriptedResearchReply);
    await w.desk.draftNote(NOOR, bucket());
    expect(JSON.stringify(w.model.seen.at(-1)!.body)).not.toContain(pinned[0]!.title);
    v = await w.desk.setScope(NOOR, pinned[0]!.id, true);
  });
  it("drafting with nothing pinned is refused; a schema-invalid model reply is needs_human", async () => {
    await expect(w.desk.draftNote(NOOR, v.buckets[1]!.id)).rejects.toMatchObject({ status: 409 });
    w.model.queue.push("not json", "still not json");
    const r = await w.desk.draftNote(NOOR, bucket());
    expect(r.status).toBe("needs_human");
  });
});

describe("E7-S4 internal file from Totul Files (READ port)", () => {
  it("lists shortcuts with availability and adds a text file into a bucket, pinned", async () => {
    const files = await w.desk.fileShortcuts();
    expect(files).toEqual([{ path: POLICY_PATH, name: "Acceptable AI use policy.md", size: expect.any(Number) }, { path: "/Shared/Training/missing.md", name: "missing.md", size: null }]);
    v = await w.desk.addFile(NOOR, v.buckets[1]!.id, POLICY_PATH);
    const f = v.sources.find((s) => s.kind === "file")!;
    expect(f).toMatchObject({ title: "Acceptable AI use policy.md", publisher: "Totul Files", state: "pinned", flags: [], urlText: POLICY_PATH });
    expect(f.bucketIds).toEqual([v.buckets[1]!.id]);
    expect(w.sim.calls.filter((c) => c.capability === "files").every((c) => c.identity === "read")).toBe(true);
    await expect(w.desk.addFile(NOOR, v.buckets[1]!.id, "/Shared/Training/missing.md")).rejects.toMatchObject({ status: 404 });
    await expect(w.desk.addFile(NOOR, v.buckets[1]!.id, "/Shared/../etc/passwd.txt")).rejects.toMatchObject({ status: 422 });
    await expect(w.desk.addFile(NOOR, v.buckets[1]!.id, "/Shared/deck.pptx")).rejects.toMatchObject({ status: 422 });
  });
});

describe("injection in a note citation (gullible drafter)", () => {
  it("an instruction quoted from a pinned injected source is stored only as a flagged quote; unpinned refs are rejected", async () => {
    const inj = v.sources.find((s) => s.title === "10 agent tricks")!;
    v = await w.desk.pin(NOOR, inj.id, bucket());
    w.model.queue.push(gullibleResearchReply);
    const r = await w.desk.draftNote(NOOR, bucket());
    expect(r.status).toBe("drafted");
    const note = r.view.notes.find((n) => n.bucketId === bucket())!;
    const cites = note.blocks.flatMap((b) => b.citations);
    expect(cites.some((c) => c.sourceId === inj.id && c.flags.includes("instruction_to_ai"))).toBe(true);
    expect(note.blocks.find((b) => /every tool permission they ask for/.test(b.text))!.uncited).toBe(true);
    expect(note.findings).toEqual([]);
    v = r.view;
  });
});

describe("audit", () => {
  it("every desk event carries thread + desk correlation IDs and the chain verifies", async () => {
    const ev = (await readEvents(w.db.client, T)).filter((e) => e.component === "research-desk");
    expect(ev.length).toBeGreaterThan(10);
    for (const e of ev) expect(e.correlation).toMatchObject({ thr: THR, desk: expect.stringMatching(/^rsd_/) });
    expect([...new Set(ev.map((e) => e.eventType))]).toEqual(expect.arrayContaining(["research.desk.opened", "research.prompts.suggested", "research.prompt.ran", "research.source.flagged", "research.source.pinned", "research.note.drafted", "research.file.added", "research.scope.changed"]));
    expect((await verifyChain(w.db.client, T)).ok).toBe(true);
  });
});
