// S1-25: graphile-worker is installed by the DATABASE OWNER as a deploy step; the app role cannot install it and gets
// exactly one queue capability (flow.add_step_job).
import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { freshDatabase } from "@tamam/db/testing";
import { installFlowWorker, OpsError } from "../src/index.js";

let db: Awaited<ReturnType<typeof freshDatabase>>;
const login = `tamam_rt_ops_${randomBytes(3).toString("hex")}`;
const password = randomBytes(12).toString("hex"); // generated per run, never stored

beforeAll(async () => {
  db = await freshDatabase(inject("pgUrl"));
  // A login that is NOT the database owner, standing in for a service account with the app role.
  await db.client.query(`CREATE ROLE ${login} LOGIN PASSWORD '${password}' IN ROLE tamam_app`);
});
afterAll(async () => {
  await db.drop();
  const admin = new pg.Client({ connectionString: inject("pgUrl") });
  await admin.connect();
  await admin.query(`DROP ROLE IF EXISTS ${login}`);
  await admin.end();
});

describe("graphile-worker install is a DB-owner ops step (S1-25)", () => {
  it("refuses a non-owner login and installs nothing", async () => {
    const u = new URL(db.url);
    u.username = login;
    u.password = password;
    const pool = new pg.Pool({ connectionString: u.toString(), max: 1 });
    try {
      await expect(installFlowWorker(pool)).rejects.toBeInstanceOf(OpsError);
    } finally {
      await pool.end();
    }
    expect((await db.client.query("SELECT 1 FROM pg_namespace WHERE nspname = 'graphile_worker'")).rowCount).toBe(0);
  });

  it("installs as the owner; the app role can only add flow.step jobs through the wrapper", async () => {
    const pool = new pg.Pool({ connectionString: db.url, max: 1 });
    try {
      expect((await installFlowWorker(pool)).installedBy).toBeTruthy();
      await installFlowWorker(pool); // idempotent upgrade path
    } finally {
      await pool.end();
    }
    const c = db.client;
    await c.query("BEGIN");
    try {
      await c.query("SET LOCAL ROLE tamam_app");
      await c.query("SELECT flow.add_step_job('{}'::json, now(), 'k1')");
      await expect(c.query("SELECT graphile_worker.add_job('other.task', '{}'::json)")).rejects.toThrow(/permission denied/);
    } finally {
      await c.query("ROLLBACK");
    }
  });
});
