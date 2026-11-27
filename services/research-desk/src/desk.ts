/**
 * Research desk service (E7 thin; storyboard scenes 3/5; research-desk synthesis: visible scope with checkboxes,
 * passage-level citations stored on blocks, a Findings object, generation as jobs, "new sources since" flags).
 *
 * Trifecta split (solution-architecture §4/§6): this service holds private data (internal files) and the desk state but
 * has NO web access; web results come from the Research worker through `ResearchWorker`, which is given prompt text
 * only. Nothing here has an external effect: there is no Actor, no Totul write port and no recipient anywhere.
 */
import { createHash, randomBytes } from "node:crypto";
import { append, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import { inspectUntrusted, normaliseSpace, type ResearchWorker, type WebFlag } from "@tamam/research-worker";
import type { TotulFilesRead } from "@tamam/totul-port/read";
import type pg from "pg";
import type { ResearchDrafter } from "./drafter.js";
import { checkNote } from "./postcheck.js";

export const COMPONENT = "research-desk" as const;

export class DeskError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "DeskError";
  }
}

export interface DeskUser { personId: string; displayName: string }

export interface SourceView {
  id: string; kind: "web" | "file"; title: string; publisher: string; published: string | null; urlText: string | null;
  excerpt: string; flags: WebFlag[]; flaggedQuote: string | null; state: "result" | "pinned" | "discarded"; inScope: boolean;
  bucketIds: string[]; promptId: string | null; createdAt: string;
}
export interface PromptView { id: string; text: string; origin: "tam" | "user"; edited: boolean; state: string; resultCount: number }
export interface BucketView { id: string; name: string; sourceCount: number }
export interface NoteView {
  id: string; bucketId: string; version: number; createdAt: string; uncitedCount: number;
  /** Stale-artefact flag: the bucket's pinned sources changed this many times since the note was drafted. */
  sourcesChangedCount: number; sourcesChangedAt: string | null;
  blocks: { text: string; uncited: boolean; citations: { n: number; sourceId: string; sourceTitle: string; quote: string; start: number; end: number; flags: WebFlag[] }[] }[];
  findings: { text: string; sourceIds: string[] }[];
}
export interface DeskView {
  desk: { id: string; threadId: string; topic: string };
  buckets: BucketView[];
  prompts: PromptView[];
  sources: SourceView[];
  notes: NoteView[];
  /** What the Tam (note drafter) can see: exactly the in-scope pinned sources. The web worker is shown separately. */
  scope: { buckets: number; sources: number; label: string; web: string };
  promptNotice: string | null;
  /** E8: how many slides of this thread's deck are stale because desk sources/notes changed (null = no deck). */
  slidesAffected: number | null;
}
/** E8 port: the thread's artefacts that depend on the desk (the deck). Read-only from the desk's side. */
export interface DeskArtefacts { slidesAffected(owner: DeskUser, threadId: string): Promise<number | null> }
export type RunOutcome = { status: "ok" | "partial" | "no_results"; reason?: string; added: number; flagged: number; view: DeskView };
export type DraftOutcome = { status: "drafted"; noteId: string; uncited: number; view: DeskView } | { status: "needs_human"; errors: string[]; view: DeskView };

export interface DeskDeps {
  client: pg.ClientBase;
  tenantId: string;
  worker: ResearchWorker;
  drafter: ResearchDrafter;
  /** The Totul READ port for files (E7-S4). Never the write port. */
  files: TotulFilesRead;
  /** Totul Files shortcuts offered in the "Add file" picker (deployment config). */
  fileShortcuts?: readonly string[];
  /** E8: the deck, for the real "N slides affected" (optional; without it the desk shows no deck). */
  artefacts?: DeskArtefacts;
  env: AuditEnv;
  sim: boolean;
  now?: () => Date;
}

const THREAD = /^thr_[A-Za-z0-9]{1,64}$/;
const rid = (p: string) => `${p}_${randomBytes(8).toString("hex")}`;
const TEXT_FILE = /\.(md|txt|markdown)$/i;
const FILE_PATH = /^\/[A-Za-z0-9 _.,()'\-/]{1,240}$/;
const MAX_FILE_BYTES = 256 * 1024;

export function createDesk(d: DeskDeps) {
  const c = d.client;
  const now = () => (d.now ? d.now() : new Date());
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const n = chain.then(fn); chain = n.catch(() => undefined); return n; };
  const tx = <T>(fn: () => Promise<T>) => withTenant(c, d.tenantId, fn, "tamam_app");
  const q = async <T extends pg.QueryResultRow>(sql: string, args: unknown[] = []) => (await c.query<T>(sql, args)).rows;
  const audit = (eventType: string, user: DeskUser, desk: { id: string; thread_id: string }, payload: Record<string, unknown>) =>
    append(c, { tenantId: d.tenantId, component: COMPONENT, eventType, actorIdentity: `human:${user.personId}`, env: d.env, sim: d.sim,
      correlation: { thr: desk.thread_id, desk: desk.id }, payload: payload as never, ts: now() });

  type DeskRow = { id: string; thread_id: string; topic: string; owner_id: string };
  async function deskFor(user: DeskUser, threadId: string): Promise<DeskRow> {
    const r = await q<DeskRow>("SELECT id, thread_id, topic, owner_id FROM research.desks WHERE tenant_id = $1 AND thread_id = $2", [d.tenantId, threadId]);
    if (!r[0] || r[0].owner_id !== user.personId) throw new DeskError(404, "no desk for this thread");
    return r[0];
  }
  /** Resolve an object to its desk and check ownership. */
  async function deskOf(user: DeskUser, table: "prompts" | "buckets" | "sources", id: string): Promise<DeskRow> {
    const r = await q<DeskRow>(`SELECT d.id, d.thread_id, d.topic, d.owner_id FROM research.${table} x JOIN research.desks d ON d.id = x.desk_id WHERE x.id = $1 AND x.tenant_id = $2`, [id, d.tenantId]);
    if (!r[0] || r[0].owner_id !== user.personId) throw new DeskError(404, `${table.slice(0, -1)} not found`);
    return r[0];
  }

  async function view(desk: DeskRow, promptNotice: string | null = null): Promise<DeskView> {
    const v = await viewTx(desk, promptNotice);
    const owner: DeskUser = { personId: desk.owner_id, displayName: "" };
    return { ...v, slidesAffected: d.artefacts ? await d.artefacts.slidesAffected(owner, desk.thread_id) : null };
  }
  async function viewTx(desk: DeskRow, promptNotice: string | null): Promise<Omit<DeskView, "slidesAffected">> {
    return tx(async () => {
      const buckets = await q<{ id: string; name: string; n: number }>(
        "SELECT b.id, b.name, (SELECT count(*)::int FROM research.pins p WHERE p.bucket_id = b.id) AS n FROM research.buckets b WHERE b.desk_id = $1 ORDER BY b.position, b.created_at", [desk.id]);
      const prompts = await q<{ id: string; text: string; origin: "tam" | "user"; edited: boolean; state: string; n: number }>(
        "SELECT p.id, p.text, p.origin, p.edited, p.state, (SELECT count(*)::int FROM research.sources s WHERE s.prompt_id = p.id AND s.state <> 'discarded') AS n FROM research.prompts p WHERE p.desk_id = $1 AND p.deleted_at IS NULL ORDER BY p.position, p.created_at", [desk.id]);
      const sources = await q<{ id: string; kind: "web" | "file"; title: string; publisher: string; published: string | null; url_text: string | null; excerpt: string; flags: WebFlag[]; flagged_quote: string | null; state: SourceView["state"]; in_scope: boolean; bucket_ids: string[]; prompt_id: string | null; created_at: Date }>(
        `SELECT s.*, coalesce((SELECT array_agg(p.bucket_id ORDER BY p.pinned_at) FROM research.pins p WHERE p.source_id = s.id), '{}') AS bucket_ids
           FROM research.sources s WHERE s.desk_id = $1 ORDER BY s.created_at, s.id`, [desk.id]);
      const notes = await q<{ id: string; bucket_id: string; version: number; created_at: Date; uncited_count: number; sources_changed_count: number; sources_changed_at: Date | null }>(
        "SELECT DISTINCT ON (bucket_id) id, bucket_id, version, created_at, uncited_count, sources_changed_count, sources_changed_at FROM research.notes WHERE desk_id = $1 ORDER BY bucket_id, version DESC", [desk.id]);
      const ids = notes.map((n) => n.id);
      const blocks = ids.length ? await q<{ note_id: string; idx: number; text: string; uncited: boolean }>("SELECT note_id, idx, text, uncited FROM research.note_blocks WHERE note_id = ANY($1) ORDER BY note_id, idx", [ids]) : [];
      const cites = ids.length ? await q<{ note_id: string; block_idx: number; n: number; source_id: string; quote: string; start_offset: number; end_offset: number; flags: WebFlag[] }>("SELECT * FROM research.citations WHERE note_id = ANY($1) ORDER BY note_id, block_idx, n", [ids]) : [];
      const findings = ids.length ? await q<{ note_id: string; text: string; source_ids: string[] }>("SELECT note_id, text, source_ids FROM research.findings WHERE note_id = ANY($1) ORDER BY created_at, id", [ids]) : [];
      const title = new Map(sources.map((s) => [s.id, s.title]));
      const inScopePinned = sources.filter((s) => s.state === "pinned" && s.in_scope);
      const sv: SourceView[] = sources.map((s) => ({
        id: s.id, kind: s.kind, title: s.title, publisher: s.publisher, published: s.published, urlText: s.url_text, excerpt: s.excerpt, flags: s.flags,
        flaggedQuote: s.flagged_quote, state: s.state, inScope: s.in_scope, bucketIds: s.bucket_ids, promptId: s.prompt_id, createdAt: s.created_at.toISOString(),
      }));
      return {
        desk: { id: desk.id, threadId: desk.thread_id, topic: desk.topic },
        buckets: buckets.map((b) => ({ id: b.id, name: b.name, sourceCount: b.n })),
        prompts: prompts.map((p) => ({ id: p.id, text: p.text, origin: p.origin, edited: p.edited, state: p.state, resultCount: p.n })),
        sources: sv,
        notes: notes.map((n) => ({
          id: n.id, bucketId: n.bucket_id, version: n.version, createdAt: n.created_at.toISOString(), uncitedCount: n.uncited_count,
          sourcesChangedCount: n.sources_changed_count, sourcesChangedAt: n.sources_changed_at?.toISOString() ?? null,
          blocks: blocks.filter((b) => b.note_id === n.id).map((b) => ({
            text: b.text, uncited: b.uncited,
            citations: cites.filter((x) => x.note_id === n.id && x.block_idx === b.idx).map((x) => ({ n: x.n, sourceId: x.source_id, sourceTitle: title.get(x.source_id) ?? "source", quote: x.quote, start: x.start_offset, end: x.end_offset, flags: x.flags })),
          })),
          findings: findings.filter((f) => f.note_id === n.id).map((f) => ({ text: f.text, sourceIds: f.source_ids })),
        })),
        scope: {
          buckets: buckets.length, sources: inScopePinned.length,
          label: `Desk · ${buckets.length} bucket${buckets.length === 1 ? "" : "s"} · ${inScopePinned.length} source${inScopePinned.length === 1 ? "" : "s"} · brain (read)`,
          web: "Web search: research worker only, no private data",
        },
        promptNotice,
      };
    });
  }

  async function suggest(user: DeskUser, desk: DeskRow): Promise<string | null> {
    const r = await d.drafter.suggestPrompts({ topic: desk.topic, correlation: { thr: desk.thread_id, desk: desk.id } });
    if (!r.ok) {
      await tx(() => audit("research.prompts.needs_human", user, desk, { errors: r.errors.slice(0, 5), call_ids: r.callIds }));
      return "Tam could not suggest prompts this time. Add your own below.";
    }
    const prompts = [...new Set(r.value.map((p) => normaliseSpace(p)).filter((p) => p.length >= 8))].slice(0, 8);
    await tx(async () => {
      let pos = 0;
      for (const text of prompts) await c.query("INSERT INTO research.prompts (id, tenant_id, desk_id, text, origin, position) VALUES ($1,$2,$3,$4,'tam',$5)", [rid("rpr"), d.tenantId, desk.id, text.slice(0, 400), pos++]);
      await audit("research.prompts.suggested", user, desk, { count: prompts.length, call_ids: r.callIds });
    });
    return null;
  }

  async function bumpStale(bucketId: string) {
    await c.query("UPDATE research.notes SET sources_changed_count = sources_changed_count + 1, sources_changed_at = $2 WHERE bucket_id = $1", [bucketId, now()]);
  }

  async function addSource(desk: DeskRow, s: { promptId: string | null; kind: "web" | "file"; title: string; publisher: string; published: string | null; urlText: string | null; excerpt: string; bodyText: string; sha: string; flags: WebFlag[]; flaggedQuote: string | null; state: "result" | "pinned" }): Promise<string | null> {
    const id = rid("rsrc");
    const r = await c.query(
      `INSERT INTO research.sources (id, tenant_id, desk_id, prompt_id, kind, title, publisher, published, url_text, excerpt, body_text, content_sha256, flags, flagged_quote, state, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,decode($12,'hex'),$13,$14,$15,$16) ON CONFLICT (desk_id, content_sha256) DO NOTHING`,
      [id, d.tenantId, desk.id, s.promptId, s.kind, s.title, s.publisher, s.published, s.urlText, s.excerpt, s.bodyText, s.sha, s.flags, s.flaggedQuote, s.state, now()]);
    return r.rowCount ? id : null;
  }

  return {
    /** Open (or create) the desk for a thread. A new desk gets one bucket and 5–8 Tam-suggested prompts. */
    open(user: DeskUser, input: { threadId: string; topic: string }): Promise<DeskView> {
      return serial(async () => {
        if (!THREAD.test(input.threadId)) throw new DeskError(400, "threadId must look like thr_…");
        const topic = normaliseSpace(input.topic).slice(0, 200) || "Research";
        const existing = await q<DeskRow>("SELECT id, thread_id, topic, owner_id FROM research.desks WHERE tenant_id = $1 AND thread_id = $2", [d.tenantId, input.threadId]);
        if (existing[0]) {
          if (existing[0].owner_id !== user.personId) throw new DeskError(404, "no desk for this thread");
          return view(existing[0]);
        }
        const desk: DeskRow = { id: rid("rsd"), thread_id: input.threadId, topic, owner_id: user.personId };
        await tx(async () => {
          await c.query("INSERT INTO research.desks (id, tenant_id, thread_id, topic, owner_id, created_at) VALUES ($1,$2,$3,$4,$5,$6)", [desk.id, d.tenantId, desk.thread_id, topic, user.personId, now()]);
          await c.query("INSERT INTO research.buckets (id, tenant_id, desk_id, name, position) VALUES ($1,$2,$3,'First bucket',0)", [rid("rbk"), d.tenantId, desk.id]);
          await audit("research.desk.opened", user, desk, { topic });
        });
        return view(desk, await suggest(user, desk));
      });
    },
    get(user: DeskUser, threadId: string) { return serial(async () => view(await deskFor(user, threadId))); },

    addPrompt(user: DeskUser, threadId: string, text: string) {
      return serial(async () => {
        const desk = await deskFor(user, threadId);
        const t = normaliseSpace(text);
        if (t.length < 3 || t.length > 400) throw new DeskError(422, "a prompt is 3–400 characters");
        await tx(async () => {
          const pos = (await q<{ n: number }>("SELECT coalesce(max(position), -1) + 1 AS n FROM research.prompts WHERE desk_id = $1", [desk.id]))[0]!.n;
          const id = rid("rpr");
          await c.query("INSERT INTO research.prompts (id, tenant_id, desk_id, text, origin, position) VALUES ($1,$2,$3,$4,'user',$5)", [id, d.tenantId, desk.id, t, pos]);
          await audit("research.prompt.added", user, desk, { prompt: id });
        });
        return view(desk);
      });
    },
    editPrompt(user: DeskUser, promptId: string, text: string) {
      return serial(async () => {
        const desk = await deskOf(user, "prompts", promptId);
        const t = normaliseSpace(text);
        if (t.length < 3 || t.length > 400) throw new DeskError(422, "a prompt is 3–400 characters");
        await tx(async () => {
          await c.query("UPDATE research.prompts SET text = $2, edited = true WHERE id = $1 AND deleted_at IS NULL", [promptId, t]);
          await audit("research.prompt.edited", user, desk, { prompt: promptId });
        });
        return view(desk);
      });
    },
    deletePrompt(user: DeskUser, promptId: string) {
      return serial(async () => {
        const desk = await deskOf(user, "prompts", promptId);
        await tx(async () => {
          await c.query("UPDATE research.prompts SET deleted_at = $2 WHERE id = $1", [promptId, now()]);
          await audit("research.prompt.deleted", user, desk, { prompt: promptId });
        });
        return view(desk);
      });
    },
    /** Run one prompt through the Research worker (prompt text only). Results land as unpinned source cards. */
    runPrompt(user: DeskUser, promptId: string): Promise<RunOutcome> {
      return serial(async () => {
        const desk = await deskOf(user, "prompts", promptId);
        const p = (await q<{ text: string; deleted_at: Date | null }>("SELECT text, deleted_at FROM research.prompts WHERE id = $1", [promptId]))[0]!;
        if (p.deleted_at) throw new DeskError(404, "prompt not found");
        await tx(() => c.query("UPDATE research.prompts SET state = 'running' WHERE id = $1", [promptId]));
        const started = Date.now();
        const r = await d.worker.runPrompt(p.text).catch((e: Error) => ({ status: "no_results" as const, query: p.text, cards: [] as [], reason: `worker failed: ${e.message.slice(0, 100)}` }));
        let added = 0;
        let flagged = 0;
        await tx(async () => {
          for (const card of r.cards) {
            const id = await addSource(desk, { promptId, kind: "web", title: card.title, publisher: card.publisher, published: card.published, urlText: card.urlText, excerpt: card.excerpt, bodyText: card.bodyText, sha: card.contentSha256, flags: card.flags, flaggedQuote: card.flaggedQuote, state: "result" });
            if (!id) continue;
            added++;
            if (card.flags.length) {
              flagged++;
              await audit("research.source.flagged", user, desk, { source: id, prompt: promptId, flags: card.flags });
            }
          }
          await c.query("UPDATE research.prompts SET state = $2, last_run_at = $3 WHERE id = $1", [promptId, r.status === "no_results" ? "no_results" : "answered", now()]);
          await audit("research.prompt.ran", user, desk, { prompt: promptId, status: r.status, cards: r.cards.length, added, flagged, ms: Date.now() - started, ...(r.status === "no_results" ? { reason: r.reason } : {}) });
        });
        return { status: r.status, ...(r.status === "no_results" ? { reason: r.reason } : {}), added, flagged, view: await view(desk) };
      });
    },

    addBucket(user: DeskUser, threadId: string, name: string) {
      return serial(async () => {
        const desk = await deskFor(user, threadId);
        const n = normaliseSpace(name);
        if (!n || n.length > 80) throw new DeskError(422, "a bucket name is 1–80 characters");
        await tx(async () => {
          const pos = (await q<{ n: number }>("SELECT coalesce(max(position), -1) + 1 AS n FROM research.buckets WHERE desk_id = $1", [desk.id]))[0]!.n;
          const id = rid("rbk");
          await c.query("INSERT INTO research.buckets (id, tenant_id, desk_id, name, position) VALUES ($1,$2,$3,$4,$5)", [id, d.tenantId, desk.id, n, pos]);
          await audit("research.bucket.created", user, desk, { bucket: id });
        });
        return view(desk);
      });
    },
    renameBucket(user: DeskUser, bucketId: string, name: string) {
      return serial(async () => {
        const desk = await deskOf(user, "buckets", bucketId);
        const n = normaliseSpace(name);
        if (!n || n.length > 80) throw new DeskError(422, "a bucket name is 1–80 characters");
        await tx(async () => {
          await c.query("UPDATE research.buckets SET name = $2 WHERE id = $1", [bucketId, n]);
          await audit("research.bucket.renamed", user, desk, { bucket: bucketId });
        });
        return view(desk);
      });
    },

    pin(user: DeskUser, sourceId: string, bucketId: string) {
      return serial(async () => {
        const desk = await deskOf(user, "sources", sourceId);
        if ((await deskOf(user, "buckets", bucketId)).id !== desk.id) throw new DeskError(422, "bucket is on another desk");
        await tx(async () => {
          const r = await c.query("INSERT INTO research.pins (tenant_id, source_id, bucket_id, pinned_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [d.tenantId, sourceId, bucketId, now()]);
          await c.query("UPDATE research.sources SET state = 'pinned' WHERE id = $1", [sourceId]);
          if (r.rowCount) {
            await bumpStale(bucketId);
            await audit("research.source.pinned", user, desk, { source: sourceId, bucket: bucketId });
          }
        });
        return view(desk);
      });
    },
    unpin(user: DeskUser, sourceId: string, bucketId: string) {
      return serial(async () => {
        const desk = await deskOf(user, "sources", sourceId);
        await tx(async () => {
          const r = await c.query("DELETE FROM research.pins WHERE source_id = $1 AND bucket_id = $2", [sourceId, bucketId]);
          await c.query("UPDATE research.sources SET state = 'result' WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM research.pins WHERE source_id = $1)", [sourceId]);
          if (r.rowCount) {
            await bumpStale(bucketId);
            await audit("research.source.unpinned", user, desk, { source: sourceId, bucket: bucketId });
          }
        });
        return view(desk);
      });
    },
    discard(user: DeskUser, sourceId: string) {
      return serial(async () => {
        const desk = await deskOf(user, "sources", sourceId);
        await tx(async () => {
          const pins = await q<{ bucket_id: string }>("DELETE FROM research.pins WHERE source_id = $1 RETURNING bucket_id", [sourceId]);
          for (const p of pins) await bumpStale(p.bucket_id);
          await c.query("UPDATE research.sources SET state = 'discarded' WHERE id = $1", [sourceId]);
          await audit("research.source.discarded", user, desk, { source: sourceId });
        });
        return view(desk);
      });
    },
    /** Scope checkbox: whether the Tam (note drafter) may see this source. */
    setScope(user: DeskUser, sourceId: string, inScope: boolean) {
      return serial(async () => {
        const desk = await deskOf(user, "sources", sourceId);
        await tx(async () => {
          await c.query("UPDATE research.sources SET in_scope = $2 WHERE id = $1", [sourceId, inScope]);
          await audit("research.scope.changed", user, desk, { source: sourceId, in_scope: inScope });
        });
        return view(desk);
      });
    },

    /** Totul Files shortcuts for the picker, with whether each is readable (READ port stat). */
    async fileShortcuts(): Promise<{ path: string; name: string; size: number | null }[]> {
      const out = [];
      for (const path of d.fileShortcuts ?? []) {
        const meta = await d.files.stat(path).catch(() => null);
        out.push({ path, name: path.split("/").pop() ?? path, size: meta?.size ?? null });
      }
      return out;
    },
    /** E7-S4: add an internal text file from Totul Files (READ port) to a bucket. Inspected like any untrusted text. */
    addFile(user: DeskUser, bucketId: string, path: string) {
      return serial(async () => {
        const desk = await deskOf(user, "buckets", bucketId);
        if (!FILE_PATH.test(path) || path.includes("..")) throw new DeskError(422, "not a Totul Files path");
        if (!TEXT_FILE.test(path)) throw new DeskError(422, "only text files (.md, .txt) in this version");
        const meta = await d.files.stat(path);
        if (!meta) throw new DeskError(404, "file not found in Totul Files");
        if (meta.size > MAX_FILE_BYTES) throw new DeskError(413, "file too large for the desk");
        const bytes = await d.files.get(path);
        const raw = new TextDecoder().decode(bytes);
        const bodyText = normaliseSpace(raw).slice(0, 20_000);
        const ins = inspectUntrusted(raw);
        const name = path.split("/").pop()!;
        const sha = createHash("sha256").update(bodyText).digest("hex");
        await tx(async () => {
          let id = await addSource(desk, { promptId: null, kind: "file", title: name, publisher: "Totul Files", published: meta.modifiedAt.toISOString().slice(0, 10), urlText: path, excerpt: bodyText.slice(0, 320), bodyText, sha, flags: ins.flags, flaggedQuote: ins.quote, state: "pinned" });
          if (!id) id = (await q<{ id: string }>("SELECT id FROM research.sources WHERE desk_id = $1 AND content_sha256 = decode($2,'hex')", [desk.id, sha]))[0]!.id;
          await c.query("UPDATE research.sources SET state = 'pinned' WHERE id = $1", [id]);
          const r = await c.query("INSERT INTO research.pins (tenant_id, source_id, bucket_id, pinned_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [d.tenantId, id, bucketId, now()]);
          if (r.rowCount) await bumpStale(bucketId);
          await audit("research.file.added", user, desk, { source: id, bucket: bucketId, sha256: meta.sha256, flags: ins.flags });
        });
        return view(desk);
      });
    },

    /** Tam drafts the bucket note from the in-scope pinned sources; the post-check marks uncited sentences. */
    draftNote(user: DeskUser, bucketId: string): Promise<DraftOutcome> {
      return serial(async () => {
        const desk = await deskOf(user, "buckets", bucketId);
        const bucket = (await q<{ name: string }>("SELECT name FROM research.buckets WHERE id = $1", [bucketId]))[0]!;
        const pinned = await q<{ id: string; title: string; publisher: string; body_text: string }>(
          "SELECT s.id, s.title, s.publisher, s.body_text FROM research.pins p JOIN research.sources s ON s.id = p.source_id WHERE p.bucket_id = $1 AND s.in_scope ORDER BY p.pinned_at, s.id", [bucketId]);
        if (!pinned.length) throw new DeskError(409, "pin at least one in-scope source to this bucket first");
        const sources = pinned.slice(0, 12).map((s, i) => ({ ref: `S${i + 1}`, id: s.id, title: s.title, publisher: s.publisher, bodyText: s.body_text }));
        const r = await d.drafter.draftNote({ topic: desk.topic, bucket: bucket.name, sources: sources.map((s) => ({ ref: s.ref, title: s.title, publisher: s.publisher, text: s.bodyText.slice(0, 4000) })), correlation: { thr: desk.thread_id, desk: desk.id } });
        if (!r.ok) {
          await tx(() => audit("research.note.needs_human", user, desk, { bucket: bucketId, errors: r.errors.slice(0, 5), call_ids: r.callIds }));
          return { status: "needs_human", errors: r.errors, view: await view(desk) };
        }
        const checked = checkNote(r.value, sources);
        const noteId = rid("rnt");
        await tx(async () => {
          const version = (await q<{ n: number }>("SELECT coalesce(max(version), 0) + 1 AS n FROM research.notes WHERE bucket_id = $1", [bucketId]))[0]!.n;
          await c.query("INSERT INTO research.notes (id, tenant_id, desk_id, bucket_id, version, uncited_count, call_ids, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [noteId, d.tenantId, desk.id, bucketId, version, checked.uncitedCount, r.callIds, now()]);
          for (const [i, b] of checked.blocks.entries()) {
            await c.query("INSERT INTO research.note_blocks (tenant_id, note_id, idx, text, uncited) VALUES ($1,$2,$3,$4,$5)", [d.tenantId, noteId, i, b.text, b.uncited]);
            for (const [n, x] of b.citations.entries()) {
              await c.query("INSERT INTO research.citations (tenant_id, note_id, block_idx, n, source_id, quote, start_offset, end_offset, flags) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [d.tenantId, noteId, i, n + 1, x.sourceId, x.quote, x.start, x.end, x.flags]);
            }
          }
          for (const f of checked.findings) await c.query("INSERT INTO research.findings (id, tenant_id, desk_id, bucket_id, note_id, text, source_ids) VALUES ($1,$2,$3,$4,$5,$6,$7)", [rid("rfd"), d.tenantId, desk.id, bucketId, noteId, f.text, f.sourceIds]);
          await audit("research.note.drafted", user, desk, { note: noteId, bucket: bucketId, version, blocks: checked.blocks.length, uncited: checked.uncitedCount, rejected_citations: checked.rejected.length, flagged_citations: checked.blocks.flatMap((b) => b.citations).filter((x) => x.flags.length).length, call_ids: r.callIds });
        });
        return { status: "drafted", noteId, uncited: checked.uncitedCount, view: await view(desk) };
      });
    },
  };
}

export type Desk = ReturnType<typeof createDesk>;
