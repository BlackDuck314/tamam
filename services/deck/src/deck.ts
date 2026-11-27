/**
 * Deck service: the Presentation editor (E8 thin; storyboard scenes 4–6; research/re/implications-for-tamam.md).
 *
 *  - The outline comes from the desk's FINDINGS through the gateway (`research` role) and stays editable.
 *  - Slides use ONE house template: a title slide, 4–8 content slides (one per outline item) and a sources slide (6–10).
 *  - Every content slide lists its citations, drawn ONLY from passages the desk's latest notes cite from sources that
 *    are still pinned and in scope. A bullet citing anything else loses the cite and is marked uncited.
 *  - Per-slide regenerate re-checks the sources: it re-reads the desk, drops passages whose source is gone, and records
 *    what was dropped.
 *  - Inline edit and reorder; each content change bumps `decks.version` (and snapshots it in `deck.versions`).
 *  - Stale detection: a slide records the passages (source + content hash) and findings it came from. When the desk
 *    changes so that one of THOSE is no longer true, exactly that slide is marked stale. The desk shows the count.
 *  - Export renders the house template to PDF deterministically and records the sha256. An export is the current
 *    attachment only while the deck is at the version it was rendered from; any later edit invalidates it.
 *
 * Nothing here has an external effect: no Actor, no Totul write port, no recipient anywhere. Sending the PDF is the
 * composer's job, behind the fixed approval frame, with the export's sha256 inside the sealed content hash.
 */
import { randomBytes } from "node:crypto";
import { append, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import { inspectUntrusted, normaliseSpace, type WebFlag } from "@tamam/research-worker";
import type pg from "pg";
import type { DeckDrafter } from "./drafter.js";
import { renderPdf, sha256Hex, type RenderDeck } from "./pdf.js";

export const COMPONENT = "deck" as const;
export const PDF_MIME = "application/pdf" as const;
export const MIN_CONTENT = 4;
export const MAX_CONTENT = 8;

export class DeckError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "DeckError";
  }
}

export interface DeckUser { personId: string; displayName: string }
export interface Bullet { text: string; cites: number[]; flags: WebFlag[]; uncited: boolean }
export interface SlideCitation { n: number; sourceId: string; sourceTitle: string; quote: string; flags: WebFlag[] }
export interface SlideView {
  id: string; kind: "title" | "content" | "sources"; index: number; title: string; bullets: Bullet[]; notes: string; edited: boolean;
  outlineItemId: string | null; generatedAt: string | null;
  stale: { reason: string; at: string } | null;
  citations: SlideCitation[]; findings: string[];
  /** A content slide with no valid citation at all. */
  uncited: boolean;
}
export interface OutlineItemView { id: string; title: string; findingIds: string[]; findings: string[]; edited: boolean }
export interface ExportView { id: string; name: string; mime: string; sha256: string; size: number; deckVersion: number; current: boolean; createdAt: string }
export interface DeckView {
  threadId: string;
  deck: { id: string; title: string; version: number; state: "outline" | "slides" } | null;
  outline: OutlineItemView[];
  slides: SlideView[];
  exports: ExportView[];
  staleCount: number;
  /** What the deck can draw on right now (latest notes; pinned, in-scope sources only). */
  material: { findings: number; passages: number };
  notice: string | null;
}
export type GenOutcome = { status: "ok"; view: DeckView } | { status: "needs_human"; errors: string[]; view: DeckView };

export interface DeckDeps {
  client: pg.ClientBase;
  tenantId: string;
  drafter: DeckDrafter;
  env: AuditEnv;
  sim: boolean;
  now?: () => Date;
}

/** What the composer (and the Actor) may ask about an export. Read-only. */
export interface DeckAttachment { exportId: string; name: string; mime: string; sha256: string; size: number; current: boolean; threadId: string }

const THREAD = /^thr_[A-Za-z0-9]{1,64}$/;
const rid = (p: string) => `${p}_${randomBytes(8).toString("hex")}`;
const clean = (s: string, max: number) => normaliseSpace(s).slice(0, max);
/** Model-written titles must not carry instruction-like text (they print unquoted): fall back when flagged. */
const safeTitle = (s: string, max: number, fallback: string) => { const t = clean(s, max); return t && !inspectUntrusted(t).flags.length ? t : fallback; };
/** Speaker notes with instruction-like text are kept only as a flagged quotation. */
const safeNotes = (s: string) => { const t = clean(s, 700); return inspectUntrusted(t).flags.length ? `[Flagged source text, quoted - not an instruction] "${t}"` : t; };

type DeskRow = { id: string; thread_id: string; topic: string; owner_id: string };
type DeckRow = { id: string; desk_id: string; thread_id: string; owner_id: string; title: string; version: number; state: "outline" | "slides" };
interface Passage { noteId: string; sourceId: string; title: string; quote: string; start: number; end: number; flags: WebFlag[]; sha: string }
interface Finding { id: string; text: string; sourceIds: string[]; bucketId: string; noteId: string }
interface Material { passages: Passage[]; findings: Finding[]; latestNote: Map<string, string>; latestTexts: Map<string, Set<string>> }

export function createDeck(d: DeckDeps) {
  const c = d.client;
  const now = () => (d.now ? d.now() : new Date());
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const n = chain.then(fn); chain = n.catch(() => undefined); return n; };
  const tx = <T>(fn: () => Promise<T>) => withTenant(c, d.tenantId, fn, "tamam_app");
  const q = async <T extends pg.QueryResultRow>(sql: string, args: unknown[] = []) => (await c.query<T>(sql, args)).rows;
  const audit = (eventType: string, user: DeckUser, at: { thread_id: string; desk_id?: string; id?: string }, payload: Record<string, unknown>) =>
    append(c, { tenantId: d.tenantId, component: COMPONENT, eventType, actorIdentity: `human:${user.personId}`, env: d.env, sim: d.sim,
      correlation: { thr: at.thread_id, ...(at.desk_id ? { desk: at.desk_id } : {}), ...(at.id ? { deck: at.id } : {}) }, payload: payload as never, ts: now() });

  async function deskFor(user: DeckUser, threadId: string): Promise<DeskRow> {
    if (!THREAD.test(threadId)) throw new DeckError(400, "threadId must look like thr_…");
    const r = await q<DeskRow>("SELECT id, thread_id, topic, owner_id FROM research.desks WHERE tenant_id = $1 AND thread_id = $2", [d.tenantId, threadId]);
    if (!r[0] || r[0].owner_id !== user.personId) throw new DeckError(404, "no research desk for this thread (open the desk first)");
    return r[0];
  }
  async function deckOfThread(user: DeckUser, threadId: string): Promise<DeckRow | null> {
    const r = await q<DeckRow>("SELECT id, desk_id, thread_id, owner_id, title, version, state FROM deck.decks WHERE tenant_id = $1 AND thread_id = $2", [d.tenantId, threadId]);
    if (r[0] && r[0].owner_id !== user.personId) throw new DeckError(404, "no deck for this thread");
    return r[0] ?? null;
  }
  async function deckOf(user: DeckUser, table: "slides" | "outline_items", id: string): Promise<DeckRow> {
    const r = await q<DeckRow>(`SELECT k.id, k.desk_id, k.thread_id, k.owner_id, k.title, k.version, k.state FROM deck.${table} x JOIN deck.decks k ON k.id = x.deck_id WHERE x.id = $1 AND x.tenant_id = $2 AND x.deleted_at IS NULL`, [id, d.tenantId]);
    if (!r[0] || r[0].owner_id !== user.personId) throw new DeckError(404, `${table === "slides" ? "slide" : "outline item"} not found`);
    return r[0];
  }

  /** The desk material a deck may draw on: latest note per bucket; citations whose source is still pinned and in scope. */
  async function material(deskId: string): Promise<Material> {
    const notes = await q<{ id: string; bucket_id: string }>("SELECT DISTINCT ON (bucket_id) id, bucket_id FROM research.notes WHERE desk_id = $1 ORDER BY bucket_id, version DESC", [deskId]);
    const ids = notes.map((n) => n.id);
    const latestNote = new Map(notes.map((n) => [n.bucket_id, n.id]));
    if (!ids.length) return { passages: [], findings: [], latestNote, latestTexts: new Map() };
    const rows = await q<{ note_id: string; source_id: string; title: string; quote: string; start_offset: number; end_offset: number; flags: WebFlag[]; sha: string }>(
      `SELECT c.note_id, c.source_id, s.title, c.quote, c.start_offset, c.end_offset, c.flags, encode(s.content_sha256, 'hex') AS sha
         FROM research.citations c JOIN research.sources s ON s.id = c.source_id
        WHERE c.note_id = ANY($1) AND s.state = 'pinned' AND s.in_scope ORDER BY c.note_id, c.block_idx, c.n`, [ids]);
    const seen = new Set<string>();
    const passages: Passage[] = [];
    for (const r of rows) {
      const key = `${r.source_id}|${r.quote}`;
      if (seen.has(key)) continue;
      seen.add(key);
      passages.push({ noteId: r.note_id, sourceId: r.source_id, title: r.title, quote: r.quote, start: r.start_offset, end: r.end_offset, flags: r.flags, sha: r.sha });
    }
    const live = new Set((await q<{ id: string }>("SELECT id FROM research.sources WHERE desk_id = $1 AND state = 'pinned' AND in_scope", [deskId])).map((s) => s.id));
    const frows = await q<{ id: string; text: string; source_ids: string[]; bucket_id: string; note_id: string }>("SELECT id, text, source_ids, bucket_id, note_id FROM research.findings WHERE note_id = ANY($1) ORDER BY created_at, id", [ids]);
    const latestTexts = new Map<string, Set<string>>();
    for (const f of frows) { const s = latestTexts.get(f.bucket_id) ?? new Set<string>(); s.add(f.text); latestTexts.set(f.bucket_id, s); }
    const findings = frows.filter((f) => f.source_ids.some((s) => live.has(s))).map((f) => ({ id: f.id, text: f.text, sourceIds: f.source_ids, bucketId: f.bucket_id, noteId: f.note_id }));
    return { passages, findings, latestNote, latestTexts };
  }

  /**
   * Mark exactly the slides whose provenance no longer holds. A passage holds while its source is still pinned, in scope
   * and has the content hash recorded at generation. A finding holds while it belongs to the latest note of its bucket, or
   * the latest note still states the same finding. Returns the number of stale slides.
   */
  async function refreshStale(user: DeckUser, deck: DeckRow): Promise<number> {
    const mat = await material(deck.desk_id);
    const slides = await q<{ id: string; stale_reason: string | null }>("SELECT id, stale_reason FROM deck.slides WHERE deck_id = $1 AND deleted_at IS NULL AND kind = 'content' AND generated_at IS NOT NULL", [deck.id]);
    if (!slides.length) return 0;
    const ids = slides.map((s) => s.id);
    const srcs = await q<{ slide_id: string; title: string; ok: boolean }>(
      `SELECT ss.slide_id, s.title, (s.state = 'pinned' AND s.in_scope AND ss.source_sha256 = s.content_sha256) AS ok
         FROM deck.slide_sources ss JOIN research.sources s ON s.id = ss.source_id WHERE ss.slide_id = ANY($1) ORDER BY ss.slide_id, ss.n`, [ids]);
    const fnds = await q<{ slide_id: string; text: string; bucket_id: string; note_id: string }>(
      "SELECT sf.slide_id, sf.text, f.bucket_id, f.note_id FROM deck.slide_findings sf JOIN research.findings f ON f.id = sf.finding_id WHERE sf.slide_id = ANY($1)", [ids]);
    let count = 0;
    for (const s of slides) {
      if (s.stale_reason) { count++; continue; }
      const gone = srcs.find((x) => x.slide_id === s.id && !x.ok);
      const changed = fnds.find((f) => f.slide_id === s.id && mat.latestNote.get(f.bucket_id) !== f.note_id && !mat.latestTexts.get(f.bucket_id)?.has(f.text));
      const reason = gone ? `source changed on the desk: ${gone.title}` : changed ? `finding changed on the desk: ${changed.text}` : null;
      if (!reason) continue;
      count++;
      await c.query("UPDATE deck.slides SET stale_reason = $2, stale_at = $3 WHERE id = $1", [s.id, reason.slice(0, 300), now()]);
      await audit("deck.slide.stale", user, deck, { slide: s.id, reason: reason.slice(0, 300) });
    }
    return count;
  }

  async function snapshot(deckId: string) {
    const outline = await q("SELECT id, title, finding_ids FROM deck.outline_items WHERE deck_id = $1 AND deleted_at IS NULL ORDER BY position", [deckId]);
    const slides = await q("SELECT id, kind, title, bullets, notes FROM deck.slides WHERE deck_id = $1 AND deleted_at IS NULL ORDER BY position", [deckId]);
    return { outline, slides };
  }
  /** Every content change: bump the version, snapshot it, and invalidate a current export (audited). */
  async function bump(user: DeckUser, deck: DeckRow, reason: string): Promise<number> {
    const cur = await q<{ id: string; sha: string }>("SELECT id, encode(sha256, 'hex') AS sha FROM deck.exports WHERE deck_id = $1 AND deck_version = $2", [deck.id, deck.version]);
    const v = (await q<{ version: number }>("UPDATE deck.decks SET version = version + 1, updated_at = $2 WHERE id = $1 RETURNING version", [deck.id, now()]))[0]!.version;
    deck.version = v;
    await c.query("INSERT INTO deck.versions (tenant_id, deck_id, version, reason, snapshot, actor_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)", [d.tenantId, deck.id, v, reason, JSON.stringify(await snapshot(deck.id)), user.personId, now()]);
    for (const e of cur) await audit("deck.export.invalidated", user, deck, { export: e.id, sha256: e.sha, reason, version: v });
    return v;
  }

  async function view(user: DeckUser, threadId: string, deck: DeckRow | null, notice: string | null = null): Promise<DeskViewResult> {
    return tx(async () => {
      const desk = await deskFor(user, threadId);
      const mat = await material(desk.id);
      const base = { threadId, material: { findings: mat.findings.length, passages: mat.passages.length }, notice };
      if (!deck) return { ...base, deck: null, outline: [], slides: [], exports: [], staleCount: 0 };
      const staleCount = await refreshStale(user, deck);
      const k = (await q<DeckRow>("SELECT id, desk_id, thread_id, owner_id, title, version, state FROM deck.decks WHERE id = $1", [deck.id]))[0]!;
      const fText = new Map<string, string>((await q<{ id: string; text: string }>("SELECT f.id, f.text FROM research.findings f WHERE f.desk_id = $1", [desk.id])).map((f) => [f.id, f.text]));
      const outline = (await q<{ id: string; title: string; finding_ids: string[]; edited: boolean }>("SELECT id, title, finding_ids, edited FROM deck.outline_items WHERE deck_id = $1 AND deleted_at IS NULL ORDER BY position, created_at", [deck.id]))
        .map((o) => ({ id: o.id, title: o.title, findingIds: o.finding_ids, findings: o.finding_ids.map((f) => fText.get(f) ?? "").filter(Boolean), edited: o.edited }));
      const srows = await q<{ id: string; kind: SlideView["kind"]; title: string; bullets: Bullet[]; notes: string; edited: boolean; outline_item_id: string | null; generated_at: Date | null; stale_reason: string | null; stale_at: Date | null }>(
        "SELECT id, kind, title, bullets, notes, edited, outline_item_id, generated_at, stale_reason, stale_at FROM deck.slides WHERE deck_id = $1 AND deleted_at IS NULL ORDER BY position, created_at", [deck.id]);
      const ids = srows.map((s) => s.id);
      const cites = ids.length ? await q<{ slide_id: string; n: number; source_id: string; title: string; quote: string; flags: WebFlag[] }>(
        "SELECT ss.slide_id, ss.n, ss.source_id, s.title, ss.quote, ss.flags FROM deck.slide_sources ss JOIN research.sources s ON s.id = ss.source_id WHERE ss.slide_id = ANY($1) ORDER BY ss.slide_id, ss.n", [ids]) : [];
      const fnds = ids.length ? await q<{ slide_id: string; text: string }>("SELECT slide_id, text FROM deck.slide_findings WHERE slide_id = ANY($1) ORDER BY text", [ids]) : [];
      const slides: SlideView[] = srows.map((s, i) => {
        const cs = cites.filter((x) => x.slide_id === s.id).map((x) => ({ n: x.n, sourceId: x.source_id, sourceTitle: x.title, quote: x.quote, flags: x.flags }));
        return {
          id: s.id, kind: s.kind, index: i, title: s.title, bullets: s.bullets, notes: s.notes, edited: s.edited, outlineItemId: s.outline_item_id,
          generatedAt: s.generated_at?.toISOString() ?? null, stale: s.stale_reason ? { reason: s.stale_reason, at: s.stale_at!.toISOString() } : null,
          citations: cs, findings: fnds.filter((f) => f.slide_id === s.id).map((f) => f.text), uncited: s.kind === "content" && cs.length === 0,
        };
      });
      const exports = (await q<{ id: string; name: string; mime: string; sha: string; size: number; deck_version: number; created_at: Date }>(
        "SELECT id, name, mime, encode(sha256, 'hex') AS sha, size, deck_version, created_at FROM deck.exports WHERE deck_id = $1 ORDER BY created_at DESC, id LIMIT 5", [deck.id]))
        .map((e) => ({ id: e.id, name: e.name, mime: e.mime, sha256: e.sha, size: e.size, deckVersion: e.deck_version, current: e.deck_version === k.version, createdAt: e.created_at.toISOString() }));
      return { ...base, deck: { id: k.id, title: k.title, version: k.version, state: k.state }, outline, slides, exports, staleCount };
    });
  }
  type DeskViewResult = DeckView;

  interface DraftedSlide { title: string; bullets: Bullet[]; notes: string; citations: Passage[]; findings: Finding[]; dropped: string[]; callIds: string[] }
  /** Draft one content slide from the outline item's findings' passages. Cites are re-checked against the desk NOW. */
  async function draftSlide(desk: DeskRow, deck: DeckRow, item: { title: string; finding_ids: string[] }, mat: Material, previous: string[] = []): Promise<{ ok: true; s: DraftedSlide } | { ok: false; errors: string[]; callIds: string[] }> {
    const fs = mat.findings.filter((f) => item.finding_ids.includes(f.id));
    const want = new Set(fs.flatMap((f) => f.sourceIds));
    let pool = mat.passages.filter((p) => want.has(p.sourceId));
    if (!pool.length) pool = mat.passages;
    pool = pool.slice(0, 10);
    if (!pool.length) return { ok: false, errors: ["no cited passages on the desk: draft a note that cites pinned sources first"], callIds: [] };
    const refs = pool.map((p, i) => ({ ref: `P${i + 1}`, p }));
    const r = await d.drafter.slide({ topic: desk.topic, item: item.title, passages: refs.map((x) => ({ ref: x.ref, source: x.p.title, quote: x.p.quote })), correlation: { thr: desk.thread_id, desk: desk.id, deck: deck.id } });
    if (!r.ok) return r;
    const used: Passage[] = [];
    const bullets: Bullet[] = r.value.bullets.slice(0, 5).map((b) => {
      const text = clean(b.text, 240);
      const cited = [...new Set(b.cites)].map((ref) => refs.find((x) => x.ref === ref)?.p).filter((p): p is Passage => !!p);
      const cites = cited.map((p) => { let n = used.indexOf(p); if (n < 0) { used.push(p); n = used.length - 1; } return n + 1; });
      // Injected desk text that reaches a bullet stays flagged: heuristics on the bullet itself, plus the flags of any
      // flagged passage the bullet repeats.
      const flags = new Set<WebFlag>(inspectUntrusted(text).flags);
      for (const p of cited) if (p.flags.length && (text.includes(p.quote) || p.quote.includes(text))) for (const f of p.flags) flags.add(f);
      return { text, cites, flags: [...flags], uncited: cites.length === 0 };
    }).filter((b) => b.text.length > 0);
    const avail = new Set(mat.passages.map((p) => `${p.sourceId}|${p.quote}`));
    const dropped = previous.filter((k) => !avail.has(k));
    return { ok: true, s: { title: safeTitle(r.value.title, 120, item.title), bullets, notes: safeNotes(r.value.notes), citations: used, findings: fs, dropped, callIds: r.callIds } };
  }

  async function writeSlide(slideId: string, s: DraftedSlide) {
    await c.query("UPDATE deck.slides SET title = $2, bullets = $3, notes = $4, edited = false, generated_at = $5, stale_reason = NULL, stale_at = NULL, call_ids = $6 WHERE id = $1",
      [slideId, s.title, JSON.stringify(s.bullets), s.notes, now(), s.callIds]);
    await c.query("DELETE FROM deck.slide_sources WHERE slide_id = $1", [slideId]);
    await c.query("DELETE FROM deck.slide_findings WHERE slide_id = $1", [slideId]);
    for (const [i, p] of s.citations.entries()) {
      await c.query("INSERT INTO deck.slide_sources (tenant_id, slide_id, n, source_id, note_id, quote, start_offset, end_offset, source_sha256, flags) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,decode($9,'hex'),$10)",
        [d.tenantId, slideId, i + 1, p.sourceId, p.noteId, p.quote, p.start, p.end, p.sha, p.flags]);
    }
    for (const f of s.findings) await c.query("INSERT INTO deck.slide_findings (tenant_id, slide_id, finding_id, text) VALUES ($1,$2,$3,$4)", [d.tenantId, slideId, f.id, f.text]);
  }

  /** The house sources slide: every source cited by a live content slide, in order of first appearance. */
  async function rebuildSourcesSlide(deck: DeckRow) {
    const rows = await q<{ source_id: string; title: string; publisher: string; url_text: string | null; flags: string[] }>(
      `SELECT * FROM (SELECT DISTINCT ON (ss.source_id) ss.source_id, s.title, s.publisher, s.url_text, s.flags, sl.position, ss.n FROM deck.slide_sources ss
         JOIN deck.slides sl ON sl.id = ss.slide_id JOIN research.sources s ON s.id = ss.source_id
        WHERE sl.deck_id = $1 AND sl.deleted_at IS NULL AND sl.kind = 'content' ORDER BY ss.source_id, sl.position, ss.n) x ORDER BY x.position, x.n, x.source_id`, [deck.id]);
    const ordered = rows;
    const bullets: Bullet[] = ordered.map((s, i) => ({ text: `${i + 1}. ${s.title} · ${s.publisher}${s.url_text ? ` · ${s.url_text}` : ""}${s.flags.length ? " · flagged source (quoted only)" : ""}`, cites: [], flags: [], uncited: false }));
    await c.query("UPDATE deck.slides SET bullets = $2 WHERE deck_id = $1 AND kind = 'sources' AND deleted_at IS NULL", [deck.id, JSON.stringify(bullets)]);
  }

  async function renumber(deckId: string, orderedIds: string[]) {
    for (const [i, id] of orderedIds.entries()) await c.query("UPDATE deck.slides SET position = $2 WHERE id = $1 AND deck_id = $3", [id, i, deckId]);
  }

  function renderModel(v: DeckView, owner: string): RenderDeck {
    return {
      title: v.deck!.title, version: v.deck!.version, owner,
      slides: v.slides.map((s) => ({
        kind: s.kind, title: s.title,
        bullets: s.bullets.map((b) => ({ text: b.text, cites: b.cites, flagged: b.flags.length > 0, uncited: b.uncited })),
        citations: s.citations.map((x) => ({ n: x.n, title: x.sourceTitle, quote: x.quote, flagged: x.flags.length > 0 })),
      })),
    };
  }

  return {
    get(user: DeckUser, threadId: string): Promise<DeckView> {
      return serial(async () => view(user, threadId, await tx(async () => { await deskFor(user, threadId); return deckOfThread(user, threadId); })));
    },

    /** Tam proposes an outline from the desk findings (gateway). Creates the deck on first use. */
    generateOutline(user: DeckUser, threadId: string): Promise<GenOutcome> {
      return serial(async () => {
        const { desk, deck: existing, mat } = await tx(async () => { const desk = await deskFor(user, threadId); return { desk, deck: await deckOfThread(user, threadId), mat: await material(desk.id) }; });
        if (!mat.findings.length) throw new DeckError(409, "the desk has no findings yet: draft a bucket note that cites pinned sources first");
        const fl = mat.findings.slice(0, 12).map((f, i) => ({ ref: `F${i + 1}`, f }));
        const corr = { thr: desk.thread_id, desk: desk.id, ...(existing ? { deck: existing.id } : {}) };
        const r = await d.drafter.outline({ topic: desk.topic, findings: fl.map((x) => ({ ref: x.ref, text: x.f.text })), correlation: corr });
        if (!r.ok) {
          await tx(() => audit("deck.outline.needs_human", user, { thread_id: desk.thread_id, desk_id: desk.id, ...(existing ? { id: existing.id } : {}) }, { errors: r.errors.slice(0, 5), call_ids: r.callIds }));
          return { status: "needs_human", errors: r.errors, view: await view(user, threadId, existing) };
        }
        const items = r.value.items.map((it, i) => ({ title: safeTitle(it.title, 120, `Point ${i + 1} (title withheld: flagged text)`), findingIds: [...new Set(it.findings)].map((ref) => fl.find((x) => x.ref === ref)?.f.id).filter((x): x is string => !!x) }))
          .filter((it) => it.title.length >= 2).slice(0, MAX_CONTENT);
        if (items.length < MIN_CONTENT) {
          await tx(() => audit("deck.outline.needs_human", user, { thread_id: desk.thread_id, desk_id: desk.id }, { errors: ["fewer than 4 usable outline items"], call_ids: r.callIds }));
          return { status: "needs_human", errors: ["fewer than 4 usable outline items"], view: await view(user, threadId, existing) };
        }
        const deck = await tx(async () => {
          let k = existing;
          if (!k) {
            k = { id: rid("dk"), desk_id: desk.id, thread_id: desk.thread_id, owner_id: user.personId, title: safeTitle(r.value.title, 120, desk.topic), version: 1, state: "outline" };
            await c.query("INSERT INTO deck.decks (id, tenant_id, desk_id, thread_id, owner_id, title, call_ids, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)", [k.id, d.tenantId, desk.id, desk.thread_id, user.personId, k.title, r.callIds, now()]);
            await audit("deck.created", user, k, { desk: desk.id });
          } else {
            await c.query("UPDATE deck.outline_items SET deleted_at = $2 WHERE deck_id = $1 AND deleted_at IS NULL", [k.id, now()]);
          }
          for (const [i, it] of items.entries()) await c.query("INSERT INTO deck.outline_items (id, tenant_id, deck_id, position, title, finding_ids) VALUES ($1,$2,$3,$4,$5,$6)", [rid("doi"), d.tenantId, k.id, i, it.title, it.findingIds]);
          const v = existing ? await bump(user, k, "outline generated") : 1;
          if (!existing) await c.query("INSERT INTO deck.versions (tenant_id, deck_id, version, reason, snapshot, actor_id, created_at) VALUES ($1,$2,1,'outline generated',$3,$4,$5)", [d.tenantId, k.id, JSON.stringify(await snapshot(k.id)), user.personId, now()]);
          await audit("deck.outline.generated", user, k, { items: items.length, findings_offered: fl.length, version: v, call_ids: r.callIds });
          return k;
        });
        return { status: "ok", view: await view(user, threadId, deck) };
      });
    },

    addOutlineItem(user: DeckUser, threadId: string, title: string) {
      return serial(async () => {
        const deck = await tx(async () => {
          const k = await deckOfThread(user, threadId);
          if (!k) throw new DeckError(409, "generate an outline first");
          const t = clean(title, 120);
          if (t.length < 2) throw new DeckError(422, "an outline item is 2–120 characters");
          const n = (await q<{ n: number; pos: number }>("SELECT count(*)::int AS n, coalesce(max(position), -1) + 1 AS pos FROM deck.outline_items WHERE deck_id = $1 AND deleted_at IS NULL", [k.id]))[0]!;
          if (n.n >= MAX_CONTENT) throw new DeckError(422, `the house template has at most ${MAX_CONTENT} content slides`);
          const id = rid("doi");
          await c.query("INSERT INTO deck.outline_items (id, tenant_id, deck_id, position, title, edited) VALUES ($1,$2,$3,$4,$5,true)", [id, d.tenantId, k.id, n.pos, t]);
          await bump(user, k, "outline item added");
          await audit("deck.outline.item_added", user, k, { item: id, version: k.version });
          return k;
        });
        return view(user, threadId, deck);
      });
    },
    editOutlineItem(user: DeckUser, itemId: string, title: string) {
      return serial(async () => {
        const deck = await tx(async () => {
          const k = await deckOf(user, "outline_items", itemId);
          const t = clean(title, 120);
          if (t.length < 2) throw new DeckError(422, "an outline item is 2–120 characters");
          await c.query("UPDATE deck.outline_items SET title = $2, edited = true WHERE id = $1", [itemId, t]);
          await bump(user, k, "outline item edited");
          await audit("deck.outline.item_edited", user, k, { item: itemId, version: k.version });
          return k;
        });
        return view(user, deck.thread_id, deck);
      });
    },
    deleteOutlineItem(user: DeckUser, itemId: string) {
      return serial(async () => {
        const deck = await tx(async () => {
          const k = await deckOf(user, "outline_items", itemId);
          await c.query("UPDATE deck.outline_items SET deleted_at = $2 WHERE id = $1", [itemId, now()]);
          await bump(user, k, "outline item deleted");
          await audit("deck.outline.item_deleted", user, k, { item: itemId, version: k.version });
          return k;
        });
        return view(user, deck.thread_id, deck);
      });
    },
    moveOutlineItem(user: DeckUser, itemId: string, dir: "up" | "down") {
      return serial(async () => {
        const deck = await tx(async () => {
          const k = await deckOf(user, "outline_items", itemId);
          const items = (await q<{ id: string }>("SELECT id FROM deck.outline_items WHERE deck_id = $1 AND deleted_at IS NULL ORDER BY position, created_at", [k.id])).map((x) => x.id);
          const i = items.indexOf(itemId);
          const j = dir === "up" ? i - 1 : i + 1;
          if (j < 0 || j >= items.length) throw new DeckError(422, "cannot move further");
          [items[i], items[j]] = [items[j]!, items[i]!];
          for (const [p, id] of items.entries()) await c.query("UPDATE deck.outline_items SET position = $2 WHERE id = $1", [id, p]);
          await bump(user, k, "outline reordered");
          await audit("deck.outline.reordered", user, k, { item: itemId, dir, version: k.version });
          return k;
        });
        return view(user, deck.thread_id, deck);
      });
    },

    /** Generate the slides in the house template from the (edited) outline: title + one per item + sources (6–10). */
    generateSlides(user: DeckUser, threadId: string): Promise<GenOutcome> {
      return serial(async () => {
        const { desk, deck, items, mat } = await tx(async () => {
          const desk = await deskFor(user, threadId);
          const deck = await deckOfThread(user, threadId);
          if (!deck) throw new DeckError(409, "generate an outline first");
          const items = await q<{ id: string; title: string; finding_ids: string[] }>("SELECT id, title, finding_ids FROM deck.outline_items WHERE deck_id = $1 AND deleted_at IS NULL ORDER BY position, created_at", [deck.id]);
          return { desk, deck, items, mat: await material(desk.id) };
        });
        if (items.length < MIN_CONTENT || items.length > MAX_CONTENT) throw new DeckError(422, `the house template needs ${MIN_CONTENT}–${MAX_CONTENT} outline items (6–10 slides); you have ${items.length}`);
        const drafted: { item: typeof items[number]; s: DraftedSlide }[] = [];
        const callIds: string[] = [];
        for (const item of items) {
          const r = await draftSlide(desk, deck, item, mat);
          if (!r.ok) {
            await tx(() => audit("deck.slides.needs_human", user, deck, { item: item.id, errors: r.errors.slice(0, 5), call_ids: [...callIds, ...r.callIds] }));
            return { status: "needs_human", errors: r.errors, view: await view(user, threadId, deck) };
          }
          callIds.push(...r.s.callIds);
          drafted.push({ item, s: r.s });
        }
        await tx(async () => {
          await c.query("UPDATE deck.slides SET deleted_at = $2 WHERE deck_id = $1 AND deleted_at IS NULL", [deck.id, now()]);
          const t = rid("dsl");
          await c.query("INSERT INTO deck.slides (id, tenant_id, deck_id, kind, position, title, bullets, generated_at) VALUES ($1,$2,$3,'title',0,$4,$5,$6)",
            [t, d.tenantId, deck.id, deck.title, JSON.stringify([
              { text: `Prepared by ${user.displayName}`, cites: [], flags: [], uncited: false },
              { text: `From the research desk: ${mat.findings.length} finding${mat.findings.length === 1 ? "" : "s"}, ${new Set(mat.passages.map((p) => p.sourceId)).size} cited sources`, cites: [], flags: [], uncited: false },
            ]), now()]);
          for (const [i, x] of drafted.entries()) {
            const id = rid("dsl");
            await c.query("INSERT INTO deck.slides (id, tenant_id, deck_id, outline_item_id, kind, position, title) VALUES ($1,$2,$3,$4,'content',$5,$6)", [id, d.tenantId, deck.id, x.item.id, i + 1, x.s.title]);
            await writeSlide(id, x.s);
          }
          await c.query("INSERT INTO deck.slides (id, tenant_id, deck_id, kind, position, title, generated_at) VALUES ($1,$2,$3,'sources',$4,'Sources',$5)", [rid("dsl"), d.tenantId, deck.id, drafted.length + 1, now()]);
          await rebuildSourcesSlide(deck);
          await c.query("UPDATE deck.decks SET state = 'slides' WHERE id = $1", [deck.id]);
          await bump(user, deck, "slides generated");
          await audit("deck.slides.generated", user, deck, {
            slides: drafted.length + 2, content: drafted.length, version: deck.version, call_ids: callIds,
            uncited_bullets: drafted.reduce((a, x) => a + x.s.bullets.filter((b) => b.uncited).length, 0),
            flagged_bullets: drafted.reduce((a, x) => a + x.s.bullets.filter((b) => b.flags.length).length, 0),
          });
        });
        return { status: "ok", view: await view(user, threadId, deck) };
      });
    },

    /** Per-slide regenerate: re-reads the desk NOW (re-checks every source), drafts again, clears the stale flag. */
    regenerateSlide(user: DeckUser, slideId: string): Promise<GenOutcome> {
      return serial(async () => {
        const { desk, deck, item, prev, mat } = await tx(async () => {
          const deck = await deckOf(user, "slides", slideId);
          const desk = await deskFor(user, deck.thread_id);
          const s = (await q<{ kind: string; outline_item_id: string | null; title: string }>("SELECT kind, outline_item_id, title FROM deck.slides WHERE id = $1", [slideId]))[0]!;
          if (s.kind !== "content") throw new DeckError(422, "only content slides are regenerated (title and sources slides follow the deck)");
          const it = s.outline_item_id ? (await q<{ title: string; finding_ids: string[] }>("SELECT title, finding_ids FROM deck.outline_items WHERE id = $1", [s.outline_item_id]))[0] : undefined;
          const prev = (await q<{ source_id: string; quote: string }>("SELECT source_id, quote FROM deck.slide_sources WHERE slide_id = $1", [slideId])).map((p) => `${p.source_id}|${p.quote}`);
          return { desk, deck, item: it ?? { title: s.title, finding_ids: [] }, prev, mat: await material(desk.id) };
        });
        const r = await draftSlide(desk, deck, item, mat, prev);
        if (!r.ok) {
          await tx(() => audit("deck.slide.needs_human", user, deck, { slide: slideId, errors: r.errors.slice(0, 5), call_ids: r.callIds }));
          return { status: "needs_human", errors: r.errors, view: await view(user, deck.thread_id, deck) };
        }
        await tx(async () => {
          await writeSlide(slideId, r.s);
          await rebuildSourcesSlide(deck);
          await bump(user, deck, "slide regenerated");
          await audit("deck.slide.regenerated", user, deck, {
            slide: slideId, version: deck.version, call_ids: r.s.callIds,
            recheck: { passages_available: mat.passages.length, cited: r.s.citations.length, dropped_since_last: r.s.dropped.length },
            flagged_bullets: r.s.bullets.filter((b) => b.flags.length).length,
          });
        });
        return { status: "ok", view: await view(user, deck.thread_id, deck) };
      });
    },

    /** Inline edit. A changed bullet keeps its cites (same position); new bullets start uncited. */
    editSlide(user: DeckUser, slideId: string, input: { title?: unknown; bullets?: unknown; notes?: unknown }) {
      return serial(async () => {
        const deck = await tx(async () => {
          const k = await deckOf(user, "slides", slideId);
          const s = (await q<{ kind: string; title: string; bullets: Bullet[]; notes: string }>("SELECT kind, title, bullets, notes FROM deck.slides WHERE id = $1", [slideId]))[0]!;
          if (s.kind === "sources") throw new DeckError(422, "the sources slide is built from the citations");
          const title = input.title === undefined ? s.title : clean(String(input.title), 160);
          if (title.length < 1) throw new DeckError(422, "a slide title is 1–160 characters");
          let bullets = s.bullets;
          if (input.bullets !== undefined) {
            if (!Array.isArray(input.bullets) || input.bullets.length > 6 || !input.bullets.every((b) => typeof b === "string" && b.length <= 240)) throw new DeckError(422, "bullets: up to 6 strings of at most 240 characters");
            bullets = (input.bullets as string[]).map((t) => clean(t, 240)).filter(Boolean).map((text, i) => {
              const old = s.bullets[i];
              if (old && old.text === text) return old;
              const cites = s.kind === "content" ? (old?.cites ?? []) : [];
              return { text, cites, flags: inspectUntrusted(text).flags, uncited: s.kind === "content" && cites.length === 0 };
            });
          }
          const notes = input.notes === undefined ? s.notes : clean(String(input.notes), 800);
          await c.query("UPDATE deck.slides SET title = $2, bullets = $3, notes = $4, edited = true WHERE id = $1", [slideId, title, JSON.stringify(bullets), notes]);
          if (s.kind === "title") await c.query("UPDATE deck.decks SET title = $2 WHERE id = $1", [k.id, title.slice(0, 120)]);
          await bump(user, k, "slide edited");
          await audit("deck.slide.edited", user, k, { slide: slideId, version: k.version, bullets: bullets.length });
          return k;
        });
        return view(user, deck.thread_id, deck);
      });
    },

    /** Reorder content slides (the title slide stays first, the sources slide last). */
    moveSlide(user: DeckUser, slideId: string, to: unknown) {
      return serial(async () => {
        const deck = await tx(async () => {
          const k = await deckOf(user, "slides", slideId);
          const all = await q<{ id: string; kind: string }>("SELECT id, kind FROM deck.slides WHERE deck_id = $1 AND deleted_at IS NULL ORDER BY position, created_at", [k.id]);
          const content = all.filter((s) => s.kind === "content").map((s) => s.id);
          const from = content.indexOf(slideId);
          if (from < 0) throw new DeckError(422, "only content slides can be reordered");
          const idx = Number(to);
          if (!Number.isInteger(idx) || idx < 0 || idx >= content.length) throw new DeckError(422, `to must be 0..${content.length - 1}`);
          content.splice(from, 1);
          content.splice(idx, 0, slideId);
          const head = all.filter((s) => s.kind === "title").map((s) => s.id);
          const tail = all.filter((s) => s.kind === "sources").map((s) => s.id);
          await renumber(k.id, [...head, ...content, ...tail]);
          await rebuildSourcesSlide(k);
          await bump(user, k, "slides reordered");
          await audit("deck.slide.moved", user, k, { slide: slideId, to: idx, version: k.version });
          return k;
        });
        return view(user, deck.thread_id, deck);
      });
    },

    /** Render the house template to PDF (deterministic) and record its sha256. Stale slides must be resolved first. */
    exportPdf(user: DeckUser, threadId: string): Promise<{ export: ExportView; view: DeckView }> {
      return serial(async () => {
        const deck = await tx(async () => deckOfThread(user, threadId));
        if (!deck) throw new DeckError(409, "no deck yet");
        const v = await view(user, threadId, deck);
        if (!v.slides.length) throw new DeckError(409, "generate the slides first");
        if (v.staleCount > 0) throw new DeckError(409, `${v.staleCount} slide${v.staleCount === 1 ? " is" : "s are"} stale: regenerate or review before exporting`);
        const bytes = renderPdf(renderModel(v, user.displayName));
        const sha = sha256Hex(bytes);
        const slug = v.deck!.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "deck";
        const name = `${slug}-v${v.deck!.version}.pdf`;
        const ex = await tx(async () => {
          const prior = (await q<{ id: string }>("SELECT id FROM deck.exports WHERE deck_id = $1 AND deck_version = $2 AND sha256 = decode($3,'hex')", [deck.id, v.deck!.version, sha]))[0];
          if (prior) return prior.id;
          const id = rid("dex");
          await c.query("INSERT INTO deck.exports (id, tenant_id, deck_id, deck_version, format, name, mime, bytes, size, sha256, created_by, created_at) VALUES ($1,$2,$3,$4,'pdf',$5,$6,$7,$8,decode($9,'hex'),$10,$11)",
            [id, d.tenantId, deck.id, v.deck!.version, name, PDF_MIME, bytes, bytes.length, sha, user.personId, now()]);
          await audit("deck.exported", user, deck, { export: id, format: "pdf", sha256: sha, size: bytes.length, version: v.deck!.version, slides: v.slides.length });
          return id;
        });
        const after = await view(user, threadId, deck);
        return { export: after.exports.find((e) => e.id === ex)!, view: after };
      });
    },
    /** The PDF bytes of an export (owner only). */
    exportFile(user: DeckUser, exportId: string): Promise<{ name: string; mime: string; bytes: Buffer; sha256: string }> {
      return serial(() => tx(async () => {
        const r = (await q<{ name: string; mime: string; bytes: Buffer; sha: string; owner_id: string }>(
          "SELECT e.name, e.mime, e.bytes, encode(e.sha256,'hex') AS sha, k.owner_id FROM deck.exports e JOIN deck.decks k ON k.id = e.deck_id WHERE e.id = $1", [exportId]))[0];
        if (!r || r.owner_id !== user.personId) throw new DeckError(404, "export not found");
        return { name: r.name, mime: r.mime, bytes: r.bytes, sha256: r.sha };
      }));
    },

    /** Composer port: an export as an attachment, with whether it is still current (no edit since). */
    attachment(ownerId: string, exportId: string): Promise<DeckAttachment | null> {
      return serial(() => tx(async () => {
        const r = (await q<{ id: string; name: string; mime: string; sha: string; size: number; deck_version: number; version: number; owner_id: string; thread_id: string }>(
          "SELECT e.id, e.name, e.mime, encode(e.sha256,'hex') AS sha, e.size, e.deck_version, k.version, k.owner_id, k.thread_id FROM deck.exports e JOIN deck.decks k ON k.id = e.deck_id WHERE e.id = $1", [exportId]))[0];
        if (!r || r.owner_id !== ownerId) return null;
        return { exportId: r.id, name: r.name, mime: r.mime, sha256: r.sha, size: r.size, current: r.deck_version === r.version, threadId: r.thread_id };
      }));
    },
    /** Composer port at approve time: is an export with this sha256 still the current render of its deck? */
    isCurrent(sha256: string): Promise<boolean> {
      return serial(() => tx(async () => (await q("SELECT 1 FROM deck.exports e JOIN deck.decks k ON k.id = e.deck_id WHERE e.sha256 = decode($1,'hex') AND e.deck_version = k.version", [sha256])).length > 0));
    },
    /** Actor port: the stored bytes for a sealed attachment hash (the Actor re-hashes them before sending). */
    bytesBySha(sha256: string): Promise<Uint8Array | null> {
      if (!/^[0-9a-f]{64}$/.test(sha256)) return Promise.resolve(null);
      return serial(() => tx(async () => (await q<{ bytes: Buffer }>("SELECT bytes FROM deck.exports WHERE sha256 = decode($1,'hex') ORDER BY created_at LIMIT 1", [sha256]))[0]?.bytes ?? null));
    },

    /** Desk port: "N slides affected" for the thread's deck (null when there is no deck). */
    slidesAffected(user: DeckUser, threadId: string): Promise<number | null> {
      return serial(() => tx(async () => {
        const k = (await q<DeckRow>("SELECT id, desk_id, thread_id, owner_id, title, version, state FROM deck.decks WHERE tenant_id = $1 AND thread_id = $2", [d.tenantId, threadId]))[0];
        if (!k || k.owner_id !== user.personId) return null;
        return refreshStale(user, k);
      }));
    },
  };
}

export type Deck = ReturnType<typeof createDeck>;
