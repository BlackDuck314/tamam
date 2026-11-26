/**
 * Directory sync (S1-07; FR-BR-5, §9): Totul READ port `changesSince` → upsert person entities and CONFIRMED facts
 * with provenance `totul:directory` / `system:directory-sync` → emit `person.joined` once per person when their start
 * date falls inside the joiner window. Uses only `@tamam/totul-port/read` (never write, INV-8).
 * Changed single-valued facts are superseded (old row `superseded`, new row `supersedes` it), never overwritten.
 * Each sync batch is one transaction: entities, facts, cursor, `person.joined` audit events and NOTIFY commit together.
 * PENDING-REAL: tested against TotulSim; the real directory delta/webhook mapping is S0-01/S0-03.
 */
import { randomBytes } from "node:crypto";
import { append } from "@tamam/audit";
import type { Person, TotulDirectoryRead } from "@tamam/totul-port/read";
import type { Brain } from "./brain.js";

export const SYNC_SOURCE = "totul:directory" as const;
export const SYNC_IDENTITY = "system:directory-sync" as const;
/** NOTIFY channel the flow runtime listens on for domain events. */
export const EVENTS_CHANNEL = "tamam_events" as const;

export interface SyncOptions { windowDays?: number; /** ISO date; defaults to the brain clock's date. */ today?: string }
export interface SyncSummary {
  added: number; updated: number; removed: number; factsInserted: number; factsSuperseded: number; joined: string[]; token: string;
}

const factId = () => `fct_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;

export async function syncDirectory(brain: Brain, tenantId: string, dir: TotulDirectoryRead, opts: SyncOptions = {}): Promise<SyncSummary> {
  const { client } = brain;
  const prev = await brain.tx(tenantId, async () =>
    (await client.query<{ token: string }>("SELECT token FROM brain.sync_state WHERE source = $1", [SYNC_SOURCE])).rows[0]?.token ?? "");
  const { changes, next } = await dir.changesSince(prev);
  const at = brain.now();
  const today = opts.today ?? at.toISOString().slice(0, 10);
  const windowDays = opts.windowDays ?? 30;
  const s: SyncSummary = { added: 0, updated: 0, removed: 0, factsInserted: 0, factsSuperseded: 0, joined: [], token: next };

  return brain.tx(tenantId, async () => {
    const q = (sql: string, p: unknown[]) => client.query(sql, p);

    async function ensureEntity(id: string, kind: string, name: string, attrs: Record<string, unknown> = {}): Promise<void> {
      await q(`INSERT INTO brain.entities (id, tenant_id, kind, display_name, attrs) VALUES ($1,$2,$3,$4,$5)
               ON CONFLICT (tenant_id, id) DO UPDATE SET display_name = EXCLUDED.display_name, attrs = brain.entities.attrs || EXCLUDED.attrs`,
      [id, tenantId, kind, name, JSON.stringify(attrs)]);
    }
    async function ensureExists(id: string, kind: string): Promise<void> {
      await q(`INSERT INTO brain.entities (id, tenant_id, kind, display_name) VALUES ($1,$2,$3,$1) ON CONFLICT (tenant_id, id) DO NOTHING`, [id, tenantId, kind]);
    }
    async function insertFact(subject: string, predicate: string, objectId: string | null, value: unknown, supersedes: string | null): Promise<void> {
      await q(`INSERT INTO brain.facts (id, tenant_id, subject_id, predicate, object_id, object_value, source, observed_at, confidence, status, confirmed_by, confirmed_at, supersedes)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1,'confirmed',$9,$8,$10)`,
      [factId(), tenantId, subject, predicate, objectId, objectId ? null : JSON.stringify(value), SYNC_SOURCE, at, SYNC_IDENTITY, supersedes]);
      s.factsInserted++;
    }
    async function supersede(ids: string[]): Promise<void> {
      if (!ids.length) return;
      await q("UPDATE brain.facts SET status = 'superseded' WHERE id = ANY($1)", [ids]);
      s.factsSuperseded += ids.length;
    }
    /** Single-valued literal predicate on a subject (email, start_date, title). */
    async function setValue(subject: string, predicate: string, value: unknown): Promise<void> {
      const { rows } = await client.query<{ id: string; object_value: unknown }>(
        "SELECT id, object_value FROM brain.facts WHERE subject_id = $1 AND predicate = $2 AND status = 'confirmed'", [subject, predicate]);
      if (value === undefined || value === null) return supersede(rows.map((r) => r.id));
      if (rows.length === 1 && JSON.stringify(rows[0]!.object_value) === JSON.stringify(value)) return;
      await supersede(rows.map((r) => r.id));
      await insertFact(subject, predicate, null, value, rows[0]?.id ?? null);
    }
    /** `manager_of` is single-valued per managed person (the object). */
    async function setManager(personId: string, managerId: string | undefined): Promise<void> {
      const { rows } = await client.query<{ id: string; subject_id: string }>(
        "SELECT id, subject_id FROM brain.facts WHERE object_id = $1 AND predicate = 'manager_of' AND status = 'confirmed'", [personId]);
      if (rows.length === 1 && rows[0]!.subject_id === managerId) return;
      await supersede(rows.map((r) => r.id));
      if (managerId) {
        await ensureExists(managerId, "person");
        await insertFact(managerId, "manager_of", personId, null, rows[0]?.id ?? null);
      }
    }
    async function setGroups(personId: string, groups: string[]): Promise<void> {
      const { rows } = await client.query<{ id: string; object_id: string }>(
        "SELECT id, object_id FROM brain.facts WHERE subject_id = $1 AND predicate = 'member_of' AND status = 'confirmed'", [personId]);
      await supersede(rows.filter((r) => !groups.includes(r.object_id)).map((r) => r.id));
      for (const g of groups) {
        if (rows.some((r) => r.object_id === g)) continue;
        await ensureExists(g, "group");
        await insertFact(personId, "member_of", g, null, null);
      }
    }
    async function maybeJoined(p: Person): Promise<void> {
      if (!p.startDate) return;
      const start = Date.parse(`${p.startDate}T00:00:00Z`);
      const anchor = Date.parse(`${today}T00:00:00Z`);
      if (!(start > anchor && start <= anchor + windowDays * 86_400_000)) return;
      const ins = await q("INSERT INTO brain.joined_emitted (tenant_id, person_id, start_date, emitted_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [tenantId, p.id, p.startDate, at]);
      if (!ins.rowCount) return;
      const ev = await append(client, {
        tenantId, component: "brain", eventType: "person.joined", actorIdentity: SYNC_IDENTITY, env: brain.env, sim: brain.sim, ts: at,
        correlation: { person: p.id }, payload: { person_id: p.id, start_date: p.startDate, source: SYNC_SOURCE },
      });
      await q("SELECT pg_notify($1, $2)", [EVENTS_CHANNEL, JSON.stringify({ type: "person.joined", tenant_id: tenantId, person_id: p.id, start_date: p.startDate, audit_seq: ev.seq })]);
      s.joined.push(p.id);
    }

    for (const c of changes) {
      if (c.kind === "removed") {
        const { rows } = await client.query<{ id: string }>(
          "SELECT id FROM brain.facts WHERE (subject_id = $1 OR object_id = $1) AND status = 'confirmed' AND source = $2", [c.id, SYNC_SOURCE]);
        await supersede(rows.map((r) => r.id));
        await q("UPDATE brain.entities SET attrs = attrs || '{\"removed\": true}'::jsonb WHERE id = $1", [c.id]);
        s.removed++;
        continue;
      }
      const p = c.person;
      await ensureEntity(p.id, "person", p.displayName, { email: p.email, ...(p.title ? { title: p.title } : {}) });
      await setValue(p.id, "email", p.email.toLowerCase());
      await setValue(p.id, "start_date", p.startDate ?? null);
      await setManager(p.id, p.managerId);
      await setGroups(p.id, p.groups);
      if (c.kind === "added") s.added++;
      else s.updated++;
      await maybeJoined(p);
    }
    await q(`INSERT INTO brain.sync_state (tenant_id, source, token, synced_at) VALUES ($1,$2,$3,$4)
             ON CONFLICT (tenant_id, source) DO UPDATE SET token = EXCLUDED.token, synced_at = EXCLUDED.synced_at`, [tenantId, SYNC_SOURCE, next, at]);
    return s;
  });
}
