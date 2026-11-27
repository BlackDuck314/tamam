import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import type pg from "pg";
import { joiners, loadFixture, migrate, readFixture, withTenant } from "../src/index.js";
import { freshDatabase } from "../src/testing.js";

let db: Awaited<ReturnType<typeof freshDatabase>>;
let c: pg.Client;
const T1 = "ten_alpha";
const T2 = "ten_beta";

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  c = db.client;
  await c.query("SELECT set_config('app.tenant_id', $1, false)", [T1]);
  await c.query(`INSERT INTO brain.entities (id, tenant_id, kind, display_name) VALUES
    ('per_a1', '${T1}', 'person', 'Alpha One'), ('per_a2', '${T1}', 'person', 'Alpha Two'), ('per_b1', '${T2}', 'person', 'Beta One')`);
  await c.query("RESET app.tenant_id");
});
afterAll(async () => db?.drop());

/** Insert a fact as tamam_app in tenant T1, overriding defaults. */
async function insertFact(over: Record<string, unknown>): Promise<void> {
  const f = {
    id: `fct_${Math.random().toString(36).slice(2)}`, tenant_id: T1, subject_id: "per_a1", predicate: "manager_of",
    object_id: "per_a2", object_value: null, source: "totul:directory", observed_at: "2026-11-30T00:00:00Z",
    confidence: 1, status: "confirmed", confirmed_by: "system:directory-sync", confirmed_at: "2026-11-30T00:00:00Z", ...over,
  };
  const cols = Object.keys(f);
  await withTenant(c, T1, () => c.query(
    `INSERT INTO brain.facts (${cols.join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")})`,
    Object.entries(f).map(([k, v]) => (k === "object_value" && v !== null ? JSON.stringify(v) : v)),
  ), "tamam_app");
}

describe("migrations", () => {
  it("are recorded and a second run applies nothing", async () => {
    const { rows } = await c.query("SELECT name FROM schema_migrations ORDER BY name");
    expect(rows.map((r) => r.name)).toEqual(["0001_roles.sql", "0002_audit.sql", "0003_brain.sql", "0004_ops.sql", "0005_platform.sql", "0006_flow.sql", "0090_brain_tenant_keys.sql", "0091_audit_correlation.sql", "0092_metric_views.sql", "0100_research.sql", "0110_deck.sql"]);
    expect(await migrate(c)).toEqual([]);
  });
  it("create the §5.1 tables and the confirmed-facts view, with RLS enabled", async () => {
    const { rows } = await c.query(`SELECT c.relname, c.relkind, c.relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'brain' AND c.relkind IN ('r','v') ORDER BY 1`);
    expect(rows).toEqual([
      { relname: "aliases", relkind: "r", relrowsecurity: true },
      { relname: "entities", relkind: "r", relrowsecurity: true },
      { relname: "facts", relkind: "r", relrowsecurity: true },
      { relname: "joined_emitted", relkind: "r", relrowsecurity: true },
      { relname: "permission_sets", relkind: "r", relrowsecurity: true },
      { relname: "sync_state", relkind: "r", relrowsecurity: true },
      { relname: "v_confirmed_facts", relkind: "v", relrowsecurity: false },
      { relname: "v_permission_sets", relkind: "v", relrowsecurity: false },
    ]);
  });
});

describe("T-BR-04: a fact without provenance is rejected", () => {
  it("accepts a fact with provenance", async () => {
    await expect(insertFact({})).resolves.toBeUndefined();
  });
  it("rejects a missing source", async () => {
    await expect(insertFact({ source: null })).rejects.toThrow(/null value in column "source"/);
  });
  it("rejects a source that is not a provenance reference", async () => {
    for (const source of ["", "someone said so", "model:", "human:karim", "http://x"]) {
      await expect(insertFact({ source, status: "proposed", confirmed_by: null, confirmed_at: null })).rejects.toThrow(/facts_source_is_provenance/);
    }
  });
  it("rejects a missing observed_at", async () => {
    await expect(insertFact({ observed_at: null })).rejects.toThrow(/null value in column "observed_at"/);
  });
  it("rejects a confirmed fact without a confirmer", async () => {
    await expect(insertFact({ confirmed_by: null })).rejects.toThrow(/check constraint/);
  });
  it("rejects a model-sourced fact confirmed by a system identity (only humans confirm model facts)", async () => {
    await expect(insertFact({ source: "model:tam_noor", confirmed_by: "system:verifier" })).rejects.toThrow(/check constraint/);
    await expect(insertFact({ source: "model:tam_noor", status: "proposed", confirmed_by: null, confirmed_at: null })).resolves.toBeUndefined();
  });
});

describe("T-BR-03: the policy role can select only v_confirmed_facts (INV-14)", () => {
  beforeAll(async () => {
    await insertFact({ id: "fct_confirmed_t1", predicate: "prefers", object_id: null, object_value: "mornings" });
    await insertFact({ id: "fct_proposed_t1", predicate: "prefers", object_id: null, object_value: "evenings", source: "model:tam_noor", status: "proposed", confirmed_by: null, confirmed_at: null });
  });
  for (const table of ["brain.facts", "brain.entities", "brain.permission_sets", "brain.aliases", "audit.events"]) {
    it(`denies SELECT on ${table}`, async () => {
      await expect(withTenant(c, T1, () => c.query(`SELECT 1 FROM ${table} LIMIT 1`), "tamam_policy")).rejects.toThrow(/permission denied/);
    });
  }
  it("denies writes through the view", async () => {
    await expect(withTenant(c, T1, () => c.query("DELETE FROM brain.v_confirmed_facts"), "tamam_policy")).rejects.toThrow(/permission denied/);
  });
  it("sees confirmed facts of its own tenant only, never proposed ones", async () => {
    const { rows } = await withTenant(c, T1, () => c.query<{ id: string; status: string; tenant_id: string }>("SELECT id, status, tenant_id FROM brain.v_confirmed_facts"), "tamam_policy");
    const ids = rows.map((r) => r.id);
    expect(ids).toContain("fct_confirmed_t1");
    expect(ids).not.toContain("fct_proposed_t1");
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(["confirmed"]));
    expect(new Set(rows.map((r) => r.tenant_id))).toEqual(new Set([T1]));
    const other = await withTenant(c, T2, () => c.query("SELECT id FROM brain.v_confirmed_facts"), "tamam_policy");
    expect(other.rows).toEqual([]);
  });
  it("in brain, only has SELECT on the confirmed-facts and permission-set views (S1-02 adds the latter)", async () => {
    const { rows } = await c.query(`SELECT table_schema || '.' || table_name AS t, privilege_type FROM information_schema.role_table_grants
      WHERE grantee = 'tamam_policy' AND table_schema IN ('brain', 'audit') ORDER BY 1, 2`);
    expect(rows).toEqual([{ t: "brain.v_confirmed_facts", privilege_type: "SELECT" }, { t: "brain.v_permission_sets", privilege_type: "SELECT" }]);
  });
});

describe("row-level security on tenant_id", () => {
  it("app role sees only its tenant's rows, and nothing without a tenant", async () => {
    const a = await withTenant(c, T1, () => c.query("SELECT id FROM brain.entities ORDER BY id"), "tamam_app");
    expect(a.rows.map((r) => r.id)).toEqual(["per_a1", "per_a2"]);
    await c.query("BEGIN");
    await c.query("SET LOCAL ROLE tamam_app");
    const none = await c.query("SELECT id FROM brain.entities");
    await c.query("ROLLBACK");
    expect(none.rows).toEqual([]);
  });
  it("app role cannot write rows for another tenant", async () => {
    await expect(withTenant(c, T1, () => c.query(`INSERT INTO brain.entities (id, tenant_id, kind) VALUES ('per_x', '${T2}', 'person')`), "tamam_app"))
      .rejects.toThrow(/row-level security/);
  });
  it("app role cannot delete facts (no DELETE grant)", async () => {
    await expect(withTenant(c, T1, () => c.query("DELETE FROM brain.facts"), "tamam_app")).rejects.toThrow(/permission denied/);
  });
});

describe("sandbox fixture v1", () => {
  const TENANT = "ten_sandbox_v1";
  const fx = readFixture();
  it("is fictitious: every person is at example.test", () => {
    expect(fx.domain).toBe("example.test");
    for (const p of fx.people) expect(p.email).toMatch(/@example\.test$/);
  });
  it("loads ≈40 people, 3 joiners and the payroll owner in under 2 s (FR-JS-1)", async () => {
    const t0 = performance.now();
    const counts = await loadFixture(c, TENANT, fx);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(2000);
    console.info(`fixture v1 loaded: ${counts.entities} entities, ${counts.facts} facts in ${ms.toFixed(0)} ms`);

    const q = async (sql: string, params: unknown[] = []) =>
      (await withTenant(c, TENANT, () => c.query(sql, params), "tamam_policy")).rows;
    const people = await withTenant(c, TENANT, () => c.query("SELECT count(*)::int AS n FROM brain.entities WHERE kind = 'person'"), "tamam_app");
    expect(people.rows[0].n).toBe(40);

    // joiners: start_date within 30 days after the fixture anchor, read through the policy view.
    const j = await q(`SELECT subject_id FROM brain.v_confirmed_facts WHERE predicate = 'start_date'
      AND (object_value #>> '{}')::date > $1::date AND (object_value #>> '{}')::date <= $1::date + 30 ORDER BY 1`, [fx.anchor_date]);
    expect(j.map((r) => r.subject_id)).toEqual(joiners(fx).map((p) => p.id).sort());
    expect(j).toHaveLength(3);

    const holder = async (role: string) => (await q("SELECT subject_id FROM brain.v_confirmed_facts WHERE predicate = 'holds_role' AND object_id = $1", [role])).map((r) => r.subject_id);
    expect(await holder("rol_payroll_owner")).toEqual(["per_leila"]);
    expect(await holder("rol_training_lead")).toEqual(["per_noor"]);
    const boss = await q("SELECT subject_id FROM brain.v_confirmed_facts WHERE predicate = 'manager_of' AND object_id = 'per_noor'");
    expect(boss.map((r) => r.subject_id)).toEqual(["per_karim"]);
    const names = await withTenant(c, TENANT, () => c.query("SELECT id, display_name FROM brain.entities WHERE id IN ('per_noor','per_karim') ORDER BY id"), "tamam_app");
    expect(names.rows).toEqual([{ id: "per_karim", display_name: "Karim Mansour" }, { id: "per_noor", display_name: "Noor Haddad" }]);
  });
  it("training-lead permission set excludes the payroll domain", async () => {
    const { rows } = await withTenant(c, TENANT, () => c.query("SELECT domains FROM brain.permission_sets WHERE role_id = 'rol_training_lead'"), "tamam_app");
    expect(rows).toEqual([{ domains: ["training"] }]);
  });
});

describe("#37 (S2-01): brain keys are tenant-scoped", () => {
  const S1 = "ten_judge_sess_a";
  const S2 = "ten_judge_sess_b";
  const fx = readFixture();
  let c2: pg.Client;
  beforeAll(async () => {
    c2 = new (c.constructor as typeof pg.Client)({ connectionString: db.url });
    await c2.connect();
  });
  afterAll(async () => c2?.end());

  it("two concurrent sandbox sessions load fixture v1 into ONE database without colliding", async () => {
    const [a, b] = await Promise.all([loadFixture(c, S1, fx), loadFixture(c2, S2, fx)]);
    expect(a).toEqual(b);
    for (const [cl, t] of [[c, S1], [c2, S2]] as const) {
      const { rows } = await withTenant(cl, t, () => cl.query("SELECT count(*)::int AS n, count(DISTINCT tenant_id)::int AS t FROM brain.entities WHERE kind = 'person'"), "tamam_app");
      expect(rows[0]).toEqual({ n: 40, t: 1 });
      const boss = await withTenant(cl, t, () => cl.query("SELECT subject_id, tenant_id FROM brain.v_confirmed_facts WHERE predicate = 'manager_of' AND object_id = 'per_noor'"), "tamam_policy");
      expect(boss.rows).toEqual([{ subject_id: "per_karim", tenant_id: t }]);
    }
    // Same entity id, two tenants, two rows.
    const { rows } = await c.query("SELECT tenant_id FROM brain.entities WHERE id = 'per_noor' AND tenant_id IN ($1, $2) ORDER BY 1", [S1, S2]);
    expect(rows.map((r) => r.tenant_id)).toEqual([S1, S2]);
  });
  it("the primary keys are (tenant_id, id[, version])", async () => {
    const { rows } = await c.query(`SELECT conrelid::regclass::text AS t, pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE contype = 'p' AND connamespace = 'brain'::regnamespace AND conrelid::regclass::text IN ('brain.entities','brain.facts','brain.permission_sets') ORDER BY 1`);
    expect(rows).toEqual([
      { t: "brain.entities", def: "PRIMARY KEY (tenant_id, id)" },
      { t: "brain.facts", def: "PRIMARY KEY (tenant_id, id)" },
      { t: "brain.permission_sets", def: "PRIMARY KEY (tenant_id, id, version)" },
    ]);
  });
  it("a fact cannot reference another tenant's entity, even with the same id (composite FK)", async () => {
    // per_b1 exists only in T2; the superuser bypasses RLS, so only the FK can stop this.
    await expect(c.query(`INSERT INTO brain.facts (id, tenant_id, subject_id, predicate, object_id, source, observed_at, confidence, status)
      VALUES ('fct_cross1', $1, 'per_a1', 'manager_of', 'per_b1', 'totul:directory', now(), 1, 'proposed')`, [T1])).rejects.toThrow(/facts_object_fkey/);
    await expect(c.query(`INSERT INTO brain.permission_sets (id, version, tenant_id, role_id, domains, action_types, recipient_classes, publish_targets, modes, sha256, created_by)
      VALUES ('ps_x', 1, $1, 'rol_training_lead', '{}', '{}', '{}', '{}', '{}', sha256('x'), 'test')`, [T1])).rejects.toThrow(/permission_sets_role_fkey/);
  });
  it("RLS still isolates the two sessions (app sees only its own tenant)", async () => {
    const { rows } = await withTenant(c, S1, () => c.query("SELECT DISTINCT tenant_id FROM brain.facts"), "tamam_app");
    expect(rows).toEqual([{ tenant_id: S1 }]);
  });
});
