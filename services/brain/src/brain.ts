/**
 * Brain service core (S1-07; FR-BR-2, FR-BR-6, FR-BR-7; solution-architecture §5.1, §9).
 * Deterministic: no model path (dependency-cruiser `no-model-path-in-brain`). Every query runs as `tamam_app`
 * with `app.tenant_id` set (RLS). Writes are limited to proposing facts (always `proposed`), human confirm/reject,
 * and directory sync (`sync.ts`). Every write is audited in the same transaction.
 */
import { randomBytes } from "node:crypto";
import { append, type AuditEnv } from "@tamam/audit";
import { withTenant } from "@tamam/db";
import type pg from "pg";

export const COMPONENT = "brain" as const;
/** Trigram threshold for name resolution (§9 [P]). */
export const TRIGRAM_MIN = 0.6;

export interface EntityRef { id: string; kind: string; displayName: string }
export interface Provenance { factId: string; source: string; observedAt: string; status: string }
export interface Entity extends EntityRef { aliases: string[]; attrs: Record<string, unknown>; facts: Fact[] }
export interface Fact {
  id: string; subjectId: string; predicate: string; objectId: string | null; objectValue: unknown; source: string;
  observedAt: string; confidence: number; status: string; confirmedBy: string | null;
}
export interface ResolveContext { currentUser?: string; courseId?: string; threadId?: string; /** ISO date; defaults to today. */ today?: string }
export interface Resolution {
  phrase: string;
  status: "resolved" | "ambiguous" | "not_found";
  kind: string | null;
  entities: EntityRef[];
  provenance: Provenance[];
  confidence: number;
  via: "alias" | "id" | "trigram" | "none";
  reason?: string;
}
export interface Joiner extends EntityRef { startDate: string; email: string | null }
export interface Recipient extends EntityRef { email: string }
export interface PersonCard extends Recipient { title: string }
/** `course.completed` is recorded as this confirmed predicate (brain predicates are snake_case). */
export const COMPLETION_PREDICATE = "course_completed" as const;
export const COMPLETION_SOURCE = "system:completion" as const;
export interface PermissionSet {
  id: string; version: number; roleId: string; domains: string[]; actionTypes: string[]; recipientClasses: string[];
  publishTargets: string[]; modes: string[]; sha256: string;
}
export interface ProposeFactInput {
  subjectId: string; predicate: string; objectId?: string; objectValue?: unknown; source: string; confidence: number;
}

export class BrainError extends Error {
  constructor(readonly code: "not_found" | "invalid" | "forbidden" | "conflict", message: string) {
    super(message);
    this.name = "BrainError";
  }
}

export interface BrainOptions { client: pg.ClientBase; env: AuditEnv; sim?: boolean; now?: () => Date }

const factId = () => `fct_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;
const PROVENANCE = /^(totul:[a-z][a-z-]*|thread:thr_[A-Za-z0-9]+|model:[a-z][a-z0-9_-]*|human:usr_[A-Za-z0-9_]+|system:[a-z][a-z-]*)$/;

interface FactRow {
  id: string; subject_id: string; predicate: string; object_id: string | null; object_value: unknown; source: string;
  observed_at: Date; confidence: string; status: string; confirmed_by: string | null;
}
const toFact = (r: FactRow): Fact => ({
  id: r.id, subjectId: r.subject_id, predicate: r.predicate, objectId: r.object_id, objectValue: r.object_value, source: r.source,
  observedAt: r.observed_at.toISOString(), confidence: Number(r.confidence), status: r.status, confirmedBy: r.confirmed_by,
});
const prov = (r: FactRow): Provenance => ({ factId: r.id, source: r.source, observedAt: r.observed_at.toISOString(), status: r.status });

export type Brain = ReturnType<typeof createBrain>;

export function createBrain(opts: BrainOptions) {
  const { client } = opts;
  const now = () => (opts.now ? opts.now() : new Date());
  let lock: Promise<unknown> = Promise.resolve();
  /** One pg client: serialise transactions. */
  const tx = <T>(tenantId: string, fn: () => Promise<T>): Promise<T> => {
    const run = lock.then(() => withTenant(client, tenantId, fn, "tamam_app"), () => withTenant(client, tenantId, fn, "tamam_app"));
    lock = run.catch(() => undefined);
    return run;
  };
  const q = <R extends pg.QueryResultRow>(sql: string, params: unknown[] = []) => client.query<R>(sql, params);
  const today = (ctx?: ResolveContext) => ctx?.today ?? now().toISOString().slice(0, 10);

  async function refs(ids: string[]): Promise<EntityRef[]> {
    if (!ids.length) return [];
    const { rows } = await q<{ id: string; kind: string; display_name: string }>(
      "SELECT id, kind, display_name FROM brain.entities WHERE id = ANY($1) ORDER BY display_name, id", [ids]);
    return rows.map((r) => ({ id: r.id, kind: r.kind, displayName: r.display_name }));
  }

  async function confirmedFacts(where: string, params: unknown[]): Promise<FactRow[]> {
    return (await q<FactRow>(`SELECT * FROM brain.v_confirmed_facts WHERE ${where} ORDER BY observed_at, id`, params)).rows;
  }

  async function joinersIn(anchor: string, windowDays: number): Promise<{ rows: FactRow[]; ids: string[] }> {
    const rows = await confirmedFacts(
      `predicate = 'start_date' AND (object_value #>> '{}')::date > $1::date AND (object_value #>> '{}')::date <= $1::date + $2::int`,
      [anchor, windowDays]);
    return { rows, ids: rows.map((r) => r.subject_id) };
  }

  /** Alias resolver functions (data in brain.aliases; the function set is closed). */
  async function runResolver(resolver: string, kind: string, ctx: ResolveContext): Promise<Omit<Resolution, "phrase" | "via">> {
    const none = (reason: string): Omit<Resolution, "phrase" | "via"> => ({ status: "not_found", kind, entities: [], provenance: [], confidence: 0, reason });
    let m: RegExpExecArray | null;
    if (resolver === "manager_of(current_user)") {
      if (!ctx.currentUser) return none("no current user");
      const rows = await confirmedFacts("predicate = 'manager_of' AND object_id = $1", [ctx.currentUser]);
      if (!rows.length) return none("no confirmed manager");
      return { status: rows.length === 1 ? "resolved" : "ambiguous", kind, entities: await refs(rows.map((r) => r.subject_id)), provenance: rows.map(prov), confidence: 1 };
    }
    if ((m = /^joiners\(window=(\d+)d\)$/.exec(resolver))) {
      const { rows, ids } = await joinersIn(today(ctx), Number(m[1]));
      return { status: "resolved", kind, entities: await refs(ids), provenance: rows.map(prov), confidence: 1 };
    }
    if ((m = /^role\((rol_[a-z0-9_]+)\)$/.exec(resolver))) {
      const rows = await confirmedFacts("predicate = 'holds_role' AND object_id = $1", [m[1]]);
      if (!rows.length) return none("role has no confirmed holder");
      return { status: rows.length === 1 ? "resolved" : "ambiguous", kind: "person", entities: await refs(rows.map((r) => r.subject_id)), provenance: rows.map(prov), confidence: 1 };
    }
    if ((m = /^context\(([a-z_]+)\)$/.exec(resolver))) {
      const want = m[1]!;
      const fromCtx = want === "course" ? ctx.courseId : undefined;
      if (fromCtx) {
        const e = await refs([fromCtx]);
        if (e.length !== 1 || e[0]!.kind !== want) return none(`context ${want} not found`);
        return { status: "resolved", kind: want, entities: e, provenance: [], confidence: 1 };
      }
      // No thread context: fall back to what the current user owns (lower confidence; owner confirms).
      if (!ctx.currentUser) return none(`no ${want} in context`);
      const rows = await confirmedFacts("predicate = 'owns' AND subject_id = $1", [ctx.currentUser]);
      const owned = (await refs(rows.map((r) => r.object_id!))).filter((e) => e.kind === want);
      if (!owned.length) return none(`no ${want} in context`);
      return { status: owned.length === 1 ? "resolved" : "ambiguous", kind: want, entities: owned, provenance: rows.filter((r) => owned.some((o) => o.id === r.object_id)).map(prov), confidence: owned.length === 1 ? 0.8 : 0.5 };
    }
    throw new BrainError("invalid", `unknown resolver ${resolver}`);
  }

  return {
    /** FR-BR-2 deterministic pipeline: alias → resolver function → exact id → trigram (≥ 0.6) → candidates. */
    resolve(tenantId: string, phrase: string, ctx: ResolveContext = {}): Promise<Resolution> {
      return tx(tenantId, async () => {
        const p = phrase.trim().toLowerCase().replace(/\s+/g, " ");
        if (!p || p.length > 200) throw new BrainError("invalid", "phrase must be 1..200 chars");
        const alias = await q<{ entity_kind: string; resolver: string }>("SELECT entity_kind, resolver FROM brain.aliases WHERE phrase = $1", [p]);
        if (alias.rows[0]) return { phrase, via: "alias", ...(await runResolver(alias.rows[0].resolver, alias.rows[0].entity_kind, ctx)) };
        const exact = await refs([phrase.trim()]);
        if (exact.length) return { phrase, via: "id", status: "resolved", kind: exact[0]!.kind, entities: exact, provenance: [], confidence: 1 };
        const { rows } = await q<{ id: string; kind: string; display_name: string; s: number }>(
          `SELECT id, kind, display_name, greatest(similarity(lower(display_name), $1), word_similarity($1, lower(display_name)),
             coalesce((SELECT max(similarity(lower(a), $1)) FROM unnest(aliases) a), 0))::float8 AS s
           FROM brain.entities WHERE kind NOT IN ('permission_set') ORDER BY s DESC, display_name LIMIT 5`, [p]);
        const hits = rows.filter((r) => r.s >= TRIGRAM_MIN);
        if (!hits.length) return { phrase, via: "none", status: "not_found", kind: null, entities: [], provenance: [], confidence: 0 };
        const top = hits[0]!;
        const close = hits.filter((h) => top.s - h.s < 0.1);
        const ents = close.map((h) => ({ id: h.id, kind: h.kind, displayName: h.display_name }));
        return { phrase, via: "trigram", status: close.length === 1 ? "resolved" : "ambiguous", kind: close.length === 1 ? top.kind : null, entities: ents, provenance: [], confidence: Number(top.s.toFixed(2)) };
      });
    },

    getEntity(tenantId: string, id: string): Promise<Entity> {
      return tx(tenantId, async () => {
        const { rows } = await q<{ id: string; kind: string; display_name: string; aliases: string[]; attrs: Record<string, unknown> }>(
          "SELECT id, kind, display_name, aliases, attrs FROM brain.entities WHERE id = $1", [id]);
        const e = rows[0];
        if (!e) throw new BrainError("not_found", `entity ${id}`);
        const facts = await confirmedFacts("subject_id = $1 OR object_id = $1", [id]);
        return { id: e.id, kind: e.kind, displayName: e.display_name, aliases: e.aliases, attrs: e.attrs, facts: facts.map(toFact) };
      });
    },

    search(tenantId: string, opts: { kind?: string; q?: string; limit?: number }): Promise<EntityRef[]> {
      return tx(tenantId, async () => {
        const { rows } = await q<{ id: string; kind: string; display_name: string }>(
          `SELECT id, kind, display_name FROM brain.entities
            WHERE ($1::text IS NULL OR kind = $1) AND ($2::text IS NULL OR word_similarity(lower($2), lower(display_name)) >= 0.5 OR lower(display_name) LIKE '%' || lower($2) || '%')
            ORDER BY CASE WHEN $2::text IS NULL THEN 0 ELSE -word_similarity(lower($2), lower(display_name)) END, display_name LIMIT $3`,
          [opts.kind ?? null, opts.q ?? null, Math.min(opts.limit ?? 20, 100)]);
        return rows.map((r) => ({ id: r.id, kind: r.kind, displayName: r.display_name }));
      });
    },

    facts(tenantId: string, opts: { subject?: string; status?: string }): Promise<Fact[]> {
      return tx(tenantId, async () => {
        const { rows } = await q<FactRow>(
          `SELECT * FROM brain.facts WHERE ($1::text IS NULL OR subject_id = $1) AND ($2::text IS NULL OR status = $2) ORDER BY observed_at, id LIMIT 500`,
          [opts.subject ?? null, opts.status ?? null]);
        return rows.map(toFact);
      });
    },

    /** People whose confirmed start date is within `windowDays` after `anchor` (default today). */
    joiners(tenantId: string, opts: { windowDays?: number; anchor?: string } = {}): Promise<Joiner[]> {
      return tx(tenantId, async () => {
        const { rows } = await joinersIn(opts.anchor ?? today(), opts.windowDays ?? 30);
        const ents = await refs(rows.map((r) => r.subject_id));
        const emails = await confirmedFacts("predicate = 'email' AND subject_id = ANY($1)", [rows.map((r) => r.subject_id)]);
        return ents.map((e) => ({
          ...e, startDate: String(rows.find((r) => r.subject_id === e.id)!.object_value),
          email: (emails.find((x) => x.subject_id === e.id)?.object_value as string | undefined) ?? null,
        })).sort((a, b) => a.startDate.localeCompare(b.startDate));
      });
    },

    /** Versioned permission set(s) of a role (latest unless `version`). */
    permissions(tenantId: string, roleId: string, version?: number): Promise<PermissionSet[]> {
      return tx(tenantId, async () => {
        const { rows } = await q<{ id: string; version: number; role_id: string; domains: string[]; action_types: string[]; recipient_classes: string[]; publish_targets: string[]; modes: string[]; sha256: Buffer }>(
          `SELECT DISTINCT ON (id) * FROM brain.permission_sets WHERE role_id = $1 AND ($2::int IS NULL OR version = $2) ORDER BY id, version DESC`,
          [roleId, version ?? null]);
        return rows.map((r) => ({ id: r.id, version: r.version, roleId: r.role_id, domains: r.domains, actionTypes: r.action_types, recipientClasses: r.recipient_classes, publishTargets: r.publish_targets, modes: r.modes, sha256: r.sha256.toString("hex") }));
      });
    },

    /** Roles a person holds (confirmed `holds_role` facts) and whom they manage. */
    rolesOf(tenantId: string, personId: string): Promise<{ roles: string[]; manages: string[] }> {
      return tx(tenantId, async () => {
        const roles = await confirmedFacts("predicate = 'holds_role' AND subject_id = $1", [personId]);
        const manages = await confirmedFacts("predicate = 'manager_of' AND subject_id = $1", [personId]);
        return { roles: roles.map((r) => r.object_id!).sort(), manages: manages.map((r) => r.object_id!).sort() };
      });
    },

    /** Look up a person by confirmed email (sign-in → person). */
    personByEmail(tenantId: string, email: string): Promise<EntityRef | null> {
      return tx(tenantId, async () => {
        const rows = await confirmedFacts("predicate = 'email' AND lower(object_value #>> '{}') = lower($1)", [email]);
        const ids = [...new Set(rows.map((r) => r.subject_id))];
        if (ids.length !== 1) return null;
        return (await refs(ids))[0] ?? null;
      });
    },

    /**
     * RecipientDirectory (for the composer, INV-2): brain ids → confirmed addresses. Fails if any id has no
     * confirmed email, so a recipient can never come from anywhere but a confirmed fact.
     */
    recipients(tenantId: string, ids: string[]): Promise<Recipient[]> {
      return tx(tenantId, async () => {
        const uniq = [...new Set(ids)];
        const rows = await confirmedFacts("predicate = 'email' AND subject_id = ANY($1)", [uniq]);
        const byId = new Map<string, string>();
        for (const r of rows) {
          if (byId.has(r.subject_id) && byId.get(r.subject_id) !== r.object_value) throw new BrainError("conflict", `${r.subject_id} has more than one confirmed email`);
          byId.set(r.subject_id, String(r.object_value));
        }
        const missing = uniq.filter((i) => !byId.has(i));
        if (missing.length) throw new BrainError("not_found", `no confirmed email for ${missing.join(", ")}`);
        return (await refs(uniq)).map((e) => ({ ...e, email: byId.get(e.id)! }));
      });
    },

    /** Picker search: people with a confirmed email, by name. Returns ids for the composer to submit. */
    searchRecipients(tenantId: string, query: string, limit = 10): Promise<Recipient[]> {
      return tx(tenantId, async () => {
        const { rows } = await q<{ id: string; kind: string; display_name: string; email: string }>(
          `SELECT e.id, e.kind, e.display_name, f.object_value #>> '{}' AS email
             FROM brain.entities e JOIN brain.v_confirmed_facts f ON f.subject_id = e.id AND f.predicate = 'email'
            WHERE e.kind = 'person' AND (word_similarity(lower($1), lower(e.display_name)) >= 0.5 OR lower(e.display_name) LIKE '%' || lower($1) || '%')
            ORDER BY word_similarity(lower($1), lower(e.display_name)) DESC, e.display_name LIMIT $2`, [query, Math.min(limit, 50)]);
        return rows.map((r) => ({ id: r.id, kind: r.kind, displayName: r.display_name, email: r.email }));
      });
    },

    /**
     * A confirmed person with exactly one confirmed email, or null (unknown ids and people without a confirmed address
     * are never mailed, INV-2). `title` is the directory display title (entity attrs), display only.
     */
    person(tenantId: string, personId: string): Promise<PersonCard | null> {
      return tx(tenantId, async () => {
        const { rows } = await q<{ display_name: string; attrs: Record<string, unknown> }>(
          "SELECT display_name, attrs FROM brain.entities WHERE id = $1 AND kind = 'person'", [personId]);
        const e = rows[0];
        if (!e) return null;
        const emails = [...new Set((await confirmedFacts("predicate = 'email' AND subject_id = $1", [personId])).map((r) => String(r.object_value)))];
        if (emails.length !== 1) return null;
        return { id: personId, kind: "person", displayName: e.display_name, email: emails[0]!, title: typeof e.attrs["title"] === "string" ? e.attrs["title"] : "" };
      });
    },

    /**
     * `course.completed` → a CONFIRMED brain fact (S1-25). The only system-confirmed write besides directory sync:
     * the completion service has already verified a signed, unreplayed token, so the fact is evidence, not a model
     * claim (source and confirmer `system:completion`). Idempotent per (person, course version).
     */
    recordCourseCompleted(tenantId: string, ev: { personId: string; courseVersion: string; runId: string }): Promise<{ fact: Fact; created: boolean }> {
      return tx(tenantId, async () => {
        if (!/^[A-Za-z0-9_.:-]{1,64}$/.test(ev.courseVersion)) throw new BrainError("invalid", "bad course version");
        if ((await refs([ev.personId])).length !== 1) throw new BrainError("not_found", `unknown person ${ev.personId}`);
        const existing = await confirmedFacts("subject_id = $1 AND predicate = $2 AND object_value #>> '{}' = $3", [ev.personId, COMPLETION_PREDICATE, ev.courseVersion]);
        if (existing[0]) return { fact: toFact(existing[0]), created: false };
        const id = factId();
        const at = now();
        const { rows } = await q<FactRow>(
          `INSERT INTO brain.facts (id, tenant_id, subject_id, predicate, object_id, object_value, source, observed_at, confidence, status, confirmed_by, confirmed_at)
           VALUES ($1,$2,$3,$4,NULL,$5,$6,$7,1,'confirmed',$6,$7) RETURNING *`,
          [id, tenantId, ev.personId, COMPLETION_PREDICATE, JSON.stringify(ev.courseVersion), COMPLETION_SOURCE, at]);
        await append(client, {
          tenantId, component: COMPONENT, eventType: "brain.fact_recorded", actorIdentity: COMPLETION_SOURCE, env: opts.env, sim: opts.sim ?? false, ts: at,
          correlation: { fact: id, run: ev.runId }, payload: { fact_id: id, subject_id: ev.personId, predicate: COMPLETION_PREDICATE, event: "course.completed", course_version: ev.courseVersion },
        });
        return { fact: toFact(rows[0]!), created: true };
      });
    },

    /** Has the person a confirmed `course_completed` fact for this course version? */
    hasCompleted(tenantId: string, personId: string, courseVersion: string): Promise<boolean> {
      return tx(tenantId, async () =>
        (await confirmedFacts("subject_id = $1 AND predicate = $2 AND object_value #>> '{}' = $3", [personId, COMPLETION_PREDICATE, courseVersion])).length > 0);
    },

    /** The only write open to Tams/MCP: a fact that is ALWAYS `proposed` (FR-BR-6). */
    proposeFact(tenantId: string, f: ProposeFactInput, by: string): Promise<Fact> {
      return tx(tenantId, async () => {
        if (!PROVENANCE.test(f.source)) throw new BrainError("invalid", "source must be provenance (totul:|thread:|model:|human:|system:)");
        if (!/^[a-z][a-z_]*$/.test(f.predicate)) throw new BrainError("invalid", "bad predicate");
        if ((f.objectId === undefined) === (f.objectValue === undefined)) throw new BrainError("invalid", "exactly one of objectId/objectValue");
        if (!(f.confidence >= 0 && f.confidence <= 1)) throw new BrainError("invalid", "confidence must be 0..1");
        if ((await refs([f.subjectId, ...(f.objectId ? [f.objectId] : [])])).length !== (f.objectId ? 2 : 1)) throw new BrainError("not_found", "unknown subject or object");
        const id = factId();
        const at = now();
        const { rows } = await q<FactRow>(
          `INSERT INTO brain.facts (id, tenant_id, subject_id, predicate, object_id, object_value, source, observed_at, confidence, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'proposed') RETURNING *`,
          [id, tenantId, f.subjectId, f.predicate, f.objectId ?? null, f.objectValue === undefined ? null : JSON.stringify(f.objectValue), f.source, at, f.confidence]);
        await append(client, {
          tenantId, component: COMPONENT, eventType: "brain.fact_proposed", actorIdentity: by, env: opts.env, sim: opts.sim ?? false, ts: at,
          correlation: { fact: id }, payload: { fact_id: id, subject_id: f.subjectId, predicate: f.predicate, source: f.source },
        });
        return toFact(rows[0]!);
      });
    },

    /** Human-only (fixed control in the api): confirm or reject a proposed fact. */
    decideFact(tenantId: string, id: string, decision: "confirm" | "reject", personId: string): Promise<Fact> {
      return tx(tenantId, async () => {
        if (!/^per_[a-z0-9_]+$/.test(personId)) throw new BrainError("forbidden", "only a signed-in person may confirm or reject facts");
        const at = now();
        const { rows } = await q<FactRow>(
          decision === "confirm"
            ? "UPDATE brain.facts SET status = 'confirmed', confirmed_by = $2, confirmed_at = $3 WHERE id = $1 AND status = 'proposed' RETURNING *"
            : "UPDATE brain.facts SET status = 'rejected' WHERE id = $1 AND status = 'proposed' AND $2::text IS NOT NULL AND $3::timestamptz IS NOT NULL RETURNING *",
          [id, personId, at]);
        if (!rows[0]) throw new BrainError("not_found", `no proposed fact ${id}`);
        await append(client, {
          tenantId, component: COMPONENT, eventType: decision === "confirm" ? "brain.fact_confirmed" : "brain.fact_rejected",
          actorIdentity: `human:${personId}`, env: opts.env, sim: opts.sim ?? false, ts: at, correlation: { fact: id }, payload: { fact_id: id },
        });
        return toFact(rows[0]);
      });
    },

    /** Internal: run a function in a tenant transaction on this brain's client (used by directory sync). */
    tx,
    env: opts.env,
    sim: opts.sim ?? false,
    now,
    client,
  };
}
