/**
 * Deck service against a real DB, the real gateway (research role on a local fake provider) and a real research desk.
 * Covers E8-S1 (outline, slides, citations, regenerate, edit, reorder, stale) and the export half of E8-S2.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readEvents, verifyChain } from "@tamam/audit";
import { createHash } from "node:crypto";
import { isOutlineRequest, isSlideRequest, deskDataFrom } from "../src/testing.js";
import { DeckError, type DeckView } from "../src/index.js";
import { KARIM, NOOR, world, type World } from "./world.js";

const T = "ten_deck";
const THR = "thr_deck1";
let w: World;
let v: DeckView;
let desk: Awaited<ReturnType<World["prepareDesk"]>>;
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
beforeAll(async () => { w = await world(T); });
afterAll(async () => { await w?.close(); });

describe("E8-S1 outline from bucket notes (editable)", () => {
  it("refuses before the desk has findings", async () => {
    await expect(w.deck.get(NOOR, THR)).rejects.toMatchObject({ status: 404 });
    await w.desk.open(NOOR, { threadId: THR, topic: "New-joiner AI course" });
    await expect(w.deck.generateOutline(NOOR, THR)).rejects.toMatchObject({ status: 409 });
  });
  it("Tam proposes 4–8 outline items from the findings via the gateway (untrusted block, tools stripped)", async () => {
    desk = await w.prepareDesk(THR, 3);
    const r = await w.deck.generateOutline(NOOR, THR);
    expect(r.status).toBe("ok");
    v = r.view;
    expect(v.deck).toMatchObject({ title: expect.stringMatching(/New-joiner AI course/), version: 1, state: "outline" });
    expect(v.outline.length).toBeGreaterThanOrEqual(4);
    expect(v.outline.length).toBeLessThanOrEqual(8);
    const nf = desk.notes[0]!.findings.length;
    expect(nf).toBeGreaterThanOrEqual(2);
    expect(v.outline.slice(0, nf).every((o) => o.findingIds.length === 1 && o.findings.length === 1)).toBe(true);
    const seen = w.model.seen.at(-1)!;
    expect(isOutlineRequest(seen)).toBe(true);
    expect(seen.body["tools"]).toBeUndefined();
    expect(deskDataFrom<{ text: string }>(seen).map((f) => f.text)).toEqual(desk.notes[0]!.findings.map((f) => f.text));
  });
  it("the outline is editable: edit, add, delete, reorder (each a new version)", async () => {
    v = await w.deck.editOutlineItem(NOOR, v.outline[0]!.id, "Least privilege for agent tools");
    expect(v.outline[0]).toMatchObject({ title: "Least privilege for agent tools", edited: true });
    expect(v.deck!.version).toBe(2);
    v = await w.deck.addOutlineItem(NOOR, THR, "Temporary item");
    const added = v.outline.at(-1)!;
    expect(added.title).toBe("Temporary item");
    v = await w.deck.deleteOutlineItem(NOOR, added.id);
    expect(v.outline.map((o) => o.id)).not.toContain(added.id);
    const second = v.outline[1]!.id;
    v = await w.deck.moveOutlineItem(NOOR, second, "up");
    expect(v.outline[0]!.id).toBe(second);
    v = await w.deck.moveOutlineItem(NOOR, second, "down");
    expect(v.outline[1]!.id).toBe(second);
    expect(v.deck!.version).toBe(6);
    await expect(w.deck.editOutlineItem(NOOR, v.outline[0]!.id, "x")).rejects.toBeInstanceOf(DeckError);
    await expect(w.deck.editOutlineItem(KARIM, v.outline[0]!.id, "Karim was here")).rejects.toMatchObject({ status: 404 });
  });
});

describe("E8-S1 slides in the house template", () => {
  it("6–10 slides: title, one content slide per outline item, sources; every content slide cites pinned, cited passages only", async () => {
    const r = await w.deck.generateSlides(NOOR, THR);
    expect(r.status).toBe("ok");
    v = r.view;
    expect(v.slides.length).toBeGreaterThanOrEqual(6);
    expect(v.slides.length).toBeLessThanOrEqual(10);
    expect(v.slides.length).toBe(v.outline.length + 2);
    expect(v.slides[0]!.kind).toBe("title");
    expect(v.slides.at(-1)!.kind).toBe("sources");
    const content = v.slides.filter((s) => s.kind === "content");
    expect(content.map((s) => s.title)).toEqual(v.outline.map((o) => o.title));
    const pinned = new Set(desk.sources.filter((s) => s.state === "pinned" && s.inScope).map((s) => s.id));
    const noteQuotes = new Set(desk.notes.flatMap((n) => n.blocks.flatMap((b) => b.citations.map((c) => `${c.sourceId}|${c.quote}`))));
    for (const s of content) {
      expect(s.uncited).toBe(false);
      expect(s.citations.length).toBeGreaterThanOrEqual(1);
      for (const c of s.citations) {
        expect(pinned.has(c.sourceId)).toBe(true);
        expect(noteQuotes.has(`${c.sourceId}|${c.quote}`)).toBe(true);
      }
      for (const b of s.bullets) for (const n of b.cites) expect(s.citations.some((c) => c.n === n)).toBe(true);
    }
    // Provenance offsets re-slice the stored source text.
    const rows = await w.q<{ quote: string; body: string; s: number; e: number; ok: boolean }>(
      "SELECT ss.quote, s.body_text AS body, ss.start_offset AS s, ss.end_offset AS e, ss.source_sha256 = s.content_sha256 AS ok FROM deck.slide_sources ss JOIN research.sources s ON s.id = ss.source_id");
    expect(rows.length).toBeGreaterThanOrEqual(content.length);
    for (const x of rows) { expect(x.body.slice(x.s, x.e)).toBe(x.quote); expect(x.ok).toBe(true); }
    // Each slide records the findings it came from.
    expect(content.every((s) => s.findings.length >= 1)).toBe(true);
    // The sources slide lists exactly the cited sources.
    const cited = new Set(content.flatMap((s) => s.citations.map((c) => c.sourceId)));
    expect(v.slides.at(-1)!.bullets.length).toBe(cited.size);
    // The slide drafter saw only cited passages, as untrusted data.
    const slideCalls = w.model.seen.filter(isSlideRequest);
    expect(slideCalls.length).toBe(content.length);
    expect(JSON.stringify(slideCalls.map((s) => s.body))).not.toContain("10 agent tricks");
  });
  it("a citation to a passage that was never offered is dropped and the bullet is marked uncited", async () => {
    const { gullibleDeckReply, scriptedDeckReply } = await import("../src/testing.js");
    const s = v.slides[1]!;
    w.deckReply.fn = gullibleDeckReply;
    try {
      v = (await w.deck.regenerateSlide(NOOR, s.id)).view;
      const g = v.slides[1]!;
      const bad = g.bullets.find((b) => /every tool permission/.test(b.text))!;
      expect(bad).toMatchObject({ cites: [], uncited: true });
      expect(g.citations.every((c) => c.n <= g.citations.length)).toBe(true);
    } finally { w.deckReply.fn = scriptedDeckReply; }
    v = (await w.deck.regenerateSlide(NOOR, s.id)).view;
    expect(v.slides[1]!.bullets.every((b) => !b.uncited)).toBe(true);
  });
  it("inline edit keeps the cites of an edited bullet; reorder moves content slides only", async () => {
    const s = v.slides[1]!;
    const bullets = s.bullets.map((b) => b.text);
    bullets[0] = `${bullets[0]} (edited by Noor)`;
    const before = v.deck!.version;
    v = await w.deck.editSlide(NOOR, s.id, { title: "Objectives", bullets: [...bullets, "Recognise a prompt-injection attempt"], notes: "Keep it short." });
    const e = v.slides[1]!;
    expect(e).toMatchObject({ title: "Objectives", edited: true, notes: "Keep it short." });
    expect(e.bullets[0]!.cites).toEqual(s.bullets[0]!.cites);
    expect(e.bullets.at(-1)).toMatchObject({ uncited: true, cites: [] });
    expect(v.deck!.version).toBe(before + 1);
    const third = v.slides[3]!.id;
    v = await w.deck.moveSlide(NOOR, third, 0);
    expect(v.slides[1]!.id).toBe(third);
    expect(v.slides[0]!.kind).toBe("title");
    await expect(w.deck.moveSlide(NOOR, v.slides[0]!.id, 1)).rejects.toMatchObject({ status: 422 });
    await expect(w.deck.editSlide(NOOR, v.slides.at(-1)!.id, { title: "x" })).rejects.toMatchObject({ status: 422 });
    await expect(w.deck.editSlide(NOOR, e.id, { bullets: "not a list" })).rejects.toMatchObject({ status: 422 });
    v = await w.deck.moveSlide(NOOR, third, 2);
  });
});

describe("E8-S1 stale detection and per-slide regenerate", () => {
  it("changing a desk source marks EXACTLY the slides that cite it; the desk count matches", async () => {
    const content = v.slides.filter((s) => s.kind === "content");
    const target = content.find((s) => s.citations.length === 1)!;
    const srcId = target.citations[0]!.sourceId;
    const affected = content.filter((s) => s.citations.some((c) => c.sourceId === srcId)).map((s) => s.id).sort();
    expect(affected.length).toBeLessThan(content.length);
    expect((await w.desk.get(NOOR, THR)).slidesAffected).toBe(0);
    const dv = await w.desk.unpin(NOOR, srcId, desk.buckets[0]!.id);
    // The research desk shows the real "N slides affected".
    expect(dv.slidesAffected).toBe(affected.length);
    expect(await w.deck.slidesAffected(NOOR, THR)).toBe(affected.length);
    v = await w.deck.get(NOOR, THR);
    expect(v.staleCount).toBe(affected.length);
    expect(v.slides.filter((s) => s.stale).map((s) => s.id).sort()).toEqual(affected);
    expect(v.slides.find((s) => s.id === target.id)!.stale!.reason).toMatch(/^source changed on the desk: /);
    expect(await w.deck.slidesAffected(KARIM, THR)).toBeNull();
    const ev = (await readEvents(w.db.client, T)).filter((e) => e.eventType === "deck.slide.stale");
    expect(ev.length).toBe(affected.length);
  });
  it("export is refused while slides are stale", async () => {
    await expect(w.deck.exportPdf(NOOR, THR)).rejects.toMatchObject({ status: 409 });
  });
  it("regenerate re-checks the sources: the removed source is no longer cited and the flag clears", async () => {
    for (const s of v.slides.filter((x) => x.stale)) {
      const removed = s.citations.map((c) => c.sourceId);
      const r = await w.deck.regenerateSlide(NOOR, s.id);
      expect(r.status).toBe("ok");
      v = r.view;
      const after = v.slides.find((x) => x.id === s.id)!;
      expect(after.stale).toBeNull();
      expect(after.citations.length).toBeGreaterThanOrEqual(1);
      const pinnedNow = new Set((await w.q<{ id: string }>("SELECT id FROM research.sources WHERE state = 'pinned' AND in_scope")).map((x) => x.id));
      for (const c of after.citations) expect(pinnedNow.has(c.sourceId)).toBe(true);
      expect(after.citations.every((c) => !removed.includes(c.sourceId) || pinnedNow.has(c.sourceId))).toBe(true);
    }
    expect(v.staleCount).toBe(0);
    const ev = (await readEvents(w.db.client, T)).filter((e) => e.eventType === "deck.slide.regenerated");
    expect((ev.at(-1)!.payload as { recheck: { dropped_since_last: number } }).recheck.dropped_since_last).toBeGreaterThanOrEqual(1);
  });
  it("a scope change is a source change too; regenerate of the title slide is refused", async () => {
    const cited = v.slides.filter((s) => s.kind === "content").flatMap((s) => s.citations.map((c) => c.sourceId));
    const id = cited[0]!;
    await w.desk.setScope(NOOR, id, false);
    v = await w.deck.get(NOOR, THR);
    expect(v.staleCount).toBeGreaterThanOrEqual(1);
    await w.desk.setScope(NOOR, id, true);
    for (const s of v.slides.filter((x) => x.stale)) v = (await w.deck.regenerateSlide(NOOR, s.id)).view;
    expect(v.staleCount).toBe(0);
    await expect(w.deck.regenerateSlide(NOOR, v.slides[0]!.id)).rejects.toMatchObject({ status: 422 });
  });
});

describe("E8-S2 export PDF (deterministic, hashed) and invalidation", () => {
  let exportId = "";
  it("renders a PDF, records its sha256, and re-exporting the same version yields the same bytes", async () => {
    const r = await w.deck.exportPdf(NOOR, THR);
    exportId = r.export.id;
    expect(r.export).toMatchObject({ mime: "application/pdf", current: true, deckVersion: r.view.deck!.version, name: expect.stringMatching(/-v\d+\.pdf$/) });
    const f = await w.deck.exportFile(NOOR, exportId);
    expect(f.bytes.subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(sha(f.bytes)).toBe(r.export.sha256);
    expect(f.bytes.toString("latin1")).toContain(`/Count ${r.view.slides.length}`);
    const again = await w.deck.exportPdf(NOOR, THR);
    expect(again.export.id).toBe(exportId);
    expect(again.export.sha256).toBe(r.export.sha256);
    const ev = (await readEvents(w.db.client, T)).filter((e) => e.eventType === "deck.exported");
    expect(ev).toHaveLength(1);
    expect(ev[0]!.payload).toMatchObject({ sha256: r.export.sha256, format: "pdf" });
    await expect(w.deck.exportFile(KARIM, exportId)).rejects.toMatchObject({ status: 404 });
  });
  it("attachment port: current while unedited; bytes by sha re-hash to the sealed value", async () => {
    const a = await w.deck.attachment(NOOR.personId, exportId);
    expect(a).toMatchObject({ exportId, current: true, mime: "application/pdf", threadId: THR });
    expect(await w.deck.attachment(KARIM.personId, exportId)).toBeNull();
    expect(await w.deck.isCurrent(a!.sha256)).toBe(true);
    expect(sha((await w.deck.bytesBySha(a!.sha256))!)).toBe(a!.sha256);
    expect(await w.deck.bytesBySha("00".repeat(32))).toBeNull();
  });
  it("an edit after export invalidates the attachment (audited); a new export is needed", async () => {
    const a = (await w.deck.attachment(NOOR.personId, exportId))!;
    v = await w.deck.editSlide(NOOR, v.slides[1]!.id, { notes: "One more speaker note." });
    expect(v.exports.find((e) => e.id === exportId)!.current).toBe(false);
    expect((await w.deck.attachment(NOOR.personId, exportId))!.current).toBe(false);
    expect(await w.deck.isCurrent(a.sha256)).toBe(false);
    const inv = (await readEvents(w.db.client, T)).filter((e) => e.eventType === "deck.export.invalidated");
    expect(inv.at(-1)!.payload).toMatchObject({ export: exportId, sha256: a.sha256 });
    const r = await w.deck.exportPdf(NOOR, THR);
    expect(r.export.id).not.toBe(exportId);
    expect(r.export.sha256).not.toBe(a.sha256);
    expect(r.export.current).toBe(true);
  });
});

describe("failure paths", () => {
  it("a schema-invalid model reply on regenerate is needs_human and changes nothing", async () => {
    const before = await w.deck.get(NOOR, THR);
    const s = before.slides[1]!;
    w.deckReply.fn = () => "not json";
    try {
      const r = await w.deck.regenerateSlide(NOOR, s.id);
      expect(r.status).toBe("needs_human");
      expect(r.view.slides[1]!.bullets).toEqual(s.bullets);
      expect(r.view.deck!.version).toBe(before.deck!.version);
    } finally {
      const { scriptedDeckReply } = await import("../src/testing.js");
      w.deckReply.fn = scriptedDeckReply;
    }
  });
});

describe("audit", () => {
  it("every deck event carries thread + deck correlation IDs; versions are snapshotted; the chain verifies", async () => {
    const ev = (await readEvents(w.db.client, T)).filter((e) => e.component === "deck");
    expect(ev.length).toBeGreaterThan(10);
    for (const e of ev) expect(e.correlation).toMatchObject({ thr: THR, deck: expect.stringMatching(/^dk_/) });
    expect([...new Set(ev.map((e) => e.eventType))]).toEqual(expect.arrayContaining([
      "deck.created", "deck.outline.generated", "deck.outline.item_edited", "deck.slides.generated", "deck.slide.edited", "deck.slide.moved",
      "deck.slide.stale", "deck.slide.regenerated", "deck.exported", "deck.export.invalidated", "deck.slide.needs_human",
    ]));
    const versions = await w.q<{ version: number }>("SELECT version FROM deck.versions ORDER BY version");
    const last = (await w.deck.get(NOOR, THR)).deck!.version;
    expect(versions.map((x) => x.version)).toEqual(Array.from({ length: last }, (_x, i) => i + 1));
    expect((await verifyChain(w.db.client, T)).ok).toBe(true);
  });
});
