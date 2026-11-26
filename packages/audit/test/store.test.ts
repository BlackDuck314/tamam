// S0-10 against Postgres: in-transaction append, insert-only table, tamper detection, export.
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import pg from "pg";
import { freshDatabase } from "@tamam/db/testing";
import { append, fromJson, readEvents, toCsv, toJson, verifyChain, verifyEvents, fromCsv, type AppendInput } from "../src/index.js";

let db: Awaited<ReturnType<typeof freshDatabase>>;
let c: pg.Client;
const base = { component: "core-actor", actorIdentity: "svc:core-actor", env: "test", correlation: { thr: "thr_test" } } as const;
const ev = (tenantId: string, eventType: string, extra: Partial<AppendInput> = {}): AppendInput => ({ ...base, tenantId, eventType, ...extra });

/** Run fn in a transaction as tamam_app (the service role: EXECUTE on audit functions only). */
async function asApp<T>(client: pg.ClientBase, fn: () => Promise<T>): Promise<T> {
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL ROLE tamam_app");
    const out = await fn();
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  c = db.client;
  await c.query("CREATE TABLE public.ops (id text PRIMARY KEY, status text)");
  await c.query("GRANT SELECT, INSERT ON public.ops TO tamam_app");
});
afterAll(async () => db?.drop());

describe("FR-OB-1: every event carries a correlation ID", () => {
  it("append refuses an event without one (missing, empty, or no prefixed id)", async () => {
    for (const correlation of [undefined, {}, { thr: "" }, { note: "no id here" }, { n: 5 }]) {
      await expect(asApp(c, () => append(c, { ...ev("ten_corr", "x.y"), correlation: correlation as never })))
        .rejects.toThrow(/no correlation ID \(FR-OB-1\)/);
    }
  });
  it("the database refuses one too (CHECK backstop for any other writer)", async () => {
    await expect(asApp(c, () => c.query(`SELECT audit.insert_event('ten_corr', 1, now(), '{}'::jsonb, 'x', 'x.y', 'svc:x', '{}'::jsonb, NULL, false, 'test',
      '\\x0000000000000000000000000000000000000000000000000000000000000000'::bytea, sha256('x'))`))).rejects.toThrow(/events_correlation_has_id/);
    await expect(asApp(c, () => c.query(`SELECT audit.insert_event('ten_corr', 1, now(), '{"run":"run_1"}'::jsonb, 'x', 'x.y', 'svc:x', '{}'::jsonb, NULL, false, 'test',
      '\\x0000000000000000000000000000000000000000000000000000000000000000'::bytea, sha256('x'))`))).resolves.toBeDefined();
  });
});

describe("audit.append is in-transaction", () => {
  it("commits together with the state change", async () => {
    await asApp(c, async () => {
      await c.query("INSERT INTO ops VALUES ('op_1', 'executed')");
      await append(c, ev("ten_tx", "op.executed", { correlation: { op: "op_1" } }));
    });
    expect((await readEvents(c, "ten_tx")).map((e) => e.eventType)).toEqual(["op.executed"]);
  });
  it("rolls back together with the state change", async () => {
    await expect(asApp(c, async () => {
      await c.query("INSERT INTO ops VALUES ('op_2', 'executed')");
      await append(c, ev("ten_tx", "op.executed", { correlation: { op: "op_2" } }));
      throw new Error("boom after audit");
    })).rejects.toThrow("boom");
    expect((await c.query("SELECT 1 FROM ops WHERE id = 'op_2'")).rowCount).toBe(0);
    expect(await readEvents(c, "ten_tx")).toHaveLength(1);
  });
  it("a failed append aborts the state change", async () => {
    await expect(asApp(c, async () => {
      await c.query("INSERT INTO ops VALUES ('op_3', 'executed')");
      await append(c, ev("ten_tx", "op.executed", { env: "production" as never }));
    })).rejects.toThrow(/check constraint/);
    expect((await c.query("SELECT 1 FROM ops WHERE id = 'op_3'")).rowCount).toBe(0);
  });
  it("refuses to run outside a transaction", async () => {
    await expect(append(c, ev("ten_tx", "op.executed"))).rejects.toThrow(/inside a transaction/);
  });
});

describe("audit.events is insert-only", () => {
  beforeAll(async () => {
    await asApp(c, async () => { for (let i = 0; i < 3; i++) await append(c, ev("ten_io", `e${i}`)); });
  });
  for (const sql of ["UPDATE audit.events SET payload = '{}' WHERE tenant_id = 'ten_io'", "DELETE FROM audit.events WHERE tenant_id = 'ten_io'", "TRUNCATE audit.events"]) {
    it(`rejects even for the table owner: ${sql.split(" ")[0]}`, async () => {
      await expect(c.query(sql)).rejects.toThrow(/insert-only \(INV-10\)/);
    });
  }
  it("service role has no direct INSERT/UPDATE/DELETE privilege", async () => {
    for (const sql of [
      "INSERT INTO audit.events (tenant_id, seq, ts, correlation, component, event_type, actor_identity, env, prev_hash, hash) VALUES ('t',1,now(),'{}','x','x','x','test','\\x00','\\x00')",
      "UPDATE audit.events SET env = 'test'",
      "DELETE FROM audit.events",
    ]) await expect(asApp(c, () => c.query(sql))).rejects.toThrow(/permission denied/);
  });
  it("insert_event refuses a forged head (wrong seq or prev_hash)", async () => {
    const zero = Buffer.alloc(32);
    await expect(asApp(c, () => c.query("SELECT audit.insert_event('ten_io', 99, now(), '{}', 'x', 'x', 'x', '{}', NULL, false, 'test', $1, $1)", [zero])))
      .rejects.toThrow(/chain head moved/);
    expect(await readEvents(c, "ten_io")).toHaveLength(3);
  });
});

describe("chain verify on the database", () => {
  it("verifies, then detects a tampered row", async () => {
    await asApp(c, async () => {
      for (let i = 1; i <= 5; i++) await append(c, ev("ten_tamper", "mail.sent", { payload: { to: ["noor.haddad@example.test"], n: i } }));
    });
    expect(await verifyChain(c, "ten_tamper")).toMatchObject({ ok: true, count: 5 });
    // Attacker with DBA rights bypasses the trigger and rewrites history.
    await c.query("ALTER TABLE audit.events DISABLE TRIGGER events_insert_only");
    await c.query(`UPDATE audit.events SET payload = '{"to":["outsider@elsewhere.invalid"],"n":3}' WHERE tenant_id = 'ten_tamper' AND seq = 3`);
    await c.query("ALTER TABLE audit.events ENABLE TRIGGER events_insert_only");
    expect(await verifyChain(c, "ten_tamper")).toMatchObject({ ok: false, failure: { seq: 3, reason: "hash_mismatch" } });
  });
  it("detects a deleted row", async () => {
    await asApp(c, async () => { for (let i = 0; i < 4; i++) await append(c, ev("ten_del", "x")); });
    await c.query("ALTER TABLE audit.events DISABLE TRIGGER events_insert_only");
    await c.query("DELETE FROM audit.events WHERE tenant_id = 'ten_del' AND seq = 2");
    await c.query("ALTER TABLE audit.events ENABLE TRIGGER events_insert_only");
    expect((await verifyChain(c, "ten_del")).failure).toEqual({ seq: 2, reason: "seq_gap" });
  });
  it("serialises concurrent appenders on one tenant into one valid chain", async () => {
    const others = await Promise.all([0, 1, 2].map(async () => { const k = new pg.Client({ connectionString: db.url }); await k.connect(); return k; }));
    try {
      await Promise.all(others.map((k, w) => (async () => {
        for (let i = 0; i < 8; i++) await asApp(k, () => append(k, ev("ten_conc", `w${w}.${i}`)));
      })()));
    } finally {
      await Promise.all(others.map((k) => k.end()));
    }
    const res = await verifyChain(c, "ten_conc");
    expect(res).toMatchObject({ ok: true, count: 24 });
  });
});

describe("message bodies stay outside the chain", () => {
  it("chain holds only the body hash; redacting the body keeps the chain valid", async () => {
    const body = "Dear Yusuf, welcome aboard. Your first-week course starts Monday.";
    const e = await asApp(c, () => append(c, ev("ten_body", "mail.sent", { body, payload: { subject: "Welcome" } })));
    expect(e.bodySha256).toMatch(/^[0-9a-f]{64}$/);
    const [stored] = await readEvents(c, "ten_body");
    expect(JSON.stringify(stored)).not.toContain("welcome aboard");
    const kept = await c.query("SELECT convert_from(body, 'UTF8') AS b FROM audit.bodies WHERE tenant_id = 'ten_body'");
    expect(kept.rows).toEqual([{ b: body }]);
    await c.query("DELETE FROM audit.bodies WHERE tenant_id = 'ten_body'");
    expect((await verifyChain(c, "ten_body")).ok).toBe(true);
  });
  it("the bodies table refuses a body that does not match its hash", async () => {
    await expect(c.query("SELECT audit.put_body('ten_body', $1, $2)", [Buffer.alloc(32), Buffer.from("x")])).rejects.toThrow(/check constraint/);
  });
});

describe("sim flag and export", () => {
  it("records sim=true and exports JSON/CSV that verify offline (T-SC-12)", async () => {
    await asApp(c, async () => {
      await append(c, ev("ten_exp", "totul.mail.send", { sim: true, env: "sandbox", correlation: { op: "op_9" } }));
      await append(c, ev("ten_exp", "verify.ok", { sim: true, env: "sandbox" }));
    });
    const events = await readEvents(c, "ten_exp");
    expect(events.map((e) => e.sim)).toEqual([true, true]);
    expect(verifyEvents(fromJson(toJson(events))).ok).toBe(true);
    expect(verifyEvents(fromCsv(toCsv(events))).ok).toBe(true);
  });
});
