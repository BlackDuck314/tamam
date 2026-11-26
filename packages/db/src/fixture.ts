import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { parse } from "yaml";
import { quoteIdent } from "./migrate.js";

export const SANDBOX_V1 = fileURLToPath(new URL("../../../fixtures/sandbox/v1/sandbox.yaml", import.meta.url));

export interface FixturePerson { id: string; name: string; email: string; title: string; manager: string | null; groups: string[]; start_date: string }
export interface SandboxFixture {
  version: 1;
  label: string;
  domain: string;
  anchor_date: string;
  joiner_window_days: number;
  groups: { id: string; name: string }[];
  people: FixturePerson[];
  roles: { id: string; name: string; holder: string; domain: string }[];
  permission_sets: { id: string; version: number; role: string; domains: string[]; action_types: string[]; recipient_classes: string[]; publish_targets: string[]; modes: string[] }[];
  aliases: { phrase: string; entity_kind: string; resolver: string }[];
  /** Optional (added in S1-07): courses and their owners. */
  courses?: { id: string; name: string; owner: string }[];
  rooms: { id: string; name: string; capacity: number }[];
  vps_slots: string[];
  inbox: { to: string; from: string; received_at: string; subject: string; body: string }[];
  busy: { person: string; start: string; end: string }[];
}

/** Parse and sanity-check a sandbox fixture (fictitious data only: every address must be @domain). */
export function readFixture(path = SANDBOX_V1): SandboxFixture {
  const f = parse(readFileSync(path, "utf8")) as SandboxFixture;
  if (f.version !== 1) throw new Error(`unsupported fixture version ${String(f.version)}`);
  if (!/\.(test|example|invalid)$/.test(f.domain)) throw new Error(`fixture domain must be a reserved test TLD, got ${f.domain}`);
  const ids = new Set(f.people.map((p) => p.id));
  for (const p of f.people) {
    if (!p.email.endsWith(`@${f.domain}`)) throw new Error(`non-fixture address ${p.email}`);
    if (p.manager && !ids.has(p.manager)) throw new Error(`unknown manager ${p.manager} for ${p.id}`);
  }
  for (const r of f.roles) if (!ids.has(r.holder)) throw new Error(`unknown role holder ${r.holder}`);
  for (const c of f.courses ?? []) if (!ids.has(c.owner)) throw new Error(`unknown course owner ${c.owner}`);
  return f;
}

/** People whose start date is within the joiner window after the anchor date. */
export function joiners(f: SandboxFixture): FixturePerson[] {
  const anchor = Date.parse(`${f.anchor_date}T00:00:00Z`);
  const end = anchor + f.joiner_window_days * 86_400_000;
  return f.people.filter((p) => {
    const s = Date.parse(`${p.start_date}T00:00:00Z`);
    return s > anchor && s <= end;
  });
}

let factCounter = 0;
const factId = () => `fct_${Date.now().toString(36)}${randomBytes(6).toString("hex")}${(factCounter++).toString(36)}`;

/**
 * Load the fixture into the brain for one tenant, in a single transaction, as `tamam_app`
 * (so RLS WITH CHECK applies). Facts are confirmed with directory-sync provenance.
 */
export async function loadFixture(client: pg.ClientBase, tenantId: string, f: SandboxFixture = readFixture(), role = "tamam_app"): Promise<{ entities: number; facts: number }> {
  const observedAt = `${f.anchor_date}T00:00:00Z`;
  const entities: { id: string; kind: string; display_name: string; attrs: unknown }[] = [
    ...f.groups.map((g) => ({ id: g.id, kind: "group", display_name: g.name, attrs: {} })),
    ...f.people.map((p) => ({ id: p.id, kind: "person", display_name: p.name, attrs: { email: p.email, title: p.title } })),
    ...f.roles.map((r) => ({ id: r.id, kind: "role", display_name: r.name, attrs: { domain: r.domain } })),
    ...(f.courses ?? []).map((c) => ({ id: c.id, kind: "course", display_name: c.name, attrs: {} })),
  ];
  const facts: { subject_id: string; predicate: string; object_id: string | null; object_value: unknown }[] = [];
  const fact = (subject_id: string, predicate: string, object_id: string | null, object_value: unknown = null) =>
    facts.push({ subject_id, predicate, object_id, object_value: object_id ? null : object_value });
  for (const p of f.people) {
    fact(p.id, "email", null, p.email);
    fact(p.id, "start_date", null, p.start_date);
    if (p.manager) fact(p.manager, "manager_of", p.id);
    for (const g of p.groups) fact(p.id, "member_of", g);
  }
  for (const r of f.roles) fact(r.holder, "holds_role", r.id);
  for (const c of f.courses ?? []) fact(c.owner, "owns", c.id);

  await client.query("BEGIN");
  try {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await client.query(`SET LOCAL ROLE ${quoteIdent(role)}`);
    await client.query(
      `INSERT INTO brain.entities (id, tenant_id, kind, display_name, attrs)
       SELECT x.id, $1, x.kind, x.display_name, x.attrs FROM jsonb_to_recordset($2::jsonb)
         AS x(id text, kind text, display_name text, attrs jsonb)`,
      [tenantId, JSON.stringify(entities)],
    );
    await client.query(
      `INSERT INTO brain.facts (id, tenant_id, subject_id, predicate, object_id, object_value, source,
         observed_at, confidence, status, confirmed_by, confirmed_at)
       SELECT x.id, $1, x.subject_id, x.predicate, x.object_id, x.object_value, 'totul:directory',
         $3::timestamptz, 1, 'confirmed', 'system:directory-sync', $3::timestamptz
       FROM jsonb_to_recordset($2::jsonb) AS x(id text, subject_id text, predicate text, object_id text, object_value jsonb)`,
      [tenantId, JSON.stringify(facts.map((x) => ({ ...x, id: factId() }))), observedAt],
    );
    for (const ps of f.permission_sets) {
      const body = { domains: ps.domains, action_types: ps.action_types, recipient_classes: ps.recipient_classes, publish_targets: ps.publish_targets, modes: ps.modes };
      const sha = createHash("sha256").update(JSON.stringify(body)).digest();
      await client.query(
        `INSERT INTO brain.permission_sets (id, version, tenant_id, role_id, domains, action_types, recipient_classes, publish_targets, modes, sha256, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'system:fixture-loader')`,
        [ps.id, ps.version, tenantId, ps.role, ps.domains, ps.action_types, ps.recipient_classes, ps.publish_targets, ps.modes, sha],
      );
    }
    await client.query(
      `INSERT INTO brain.aliases (tenant_id, phrase, entity_kind, resolver)
       SELECT $1, x.phrase, x.entity_kind, x.resolver FROM jsonb_to_recordset($2::jsonb) AS x(phrase text, entity_kind text, resolver text)`,
      [tenantId, JSON.stringify(f.aliases)],
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
  return { entities: entities.length, facts: facts.length };
}
