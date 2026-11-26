/**
 * Test-only Postgres helpers. If TAMAM_TEST_DATABASE_URL is set (CI service), it is used;
 * otherwise `startPostgres` runs a throwaway `postgres:16` container on a random localhost port
 * (name `tamam-s0-test-*`, prefix overridable with TAMAM_TEST_CONTAINER_PREFIX) and the returned stop() removes it.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { migrate } from "./migrate.js";

export interface TestServer { url: string; stop(): void }

export async function startPostgres(): Promise<TestServer> {
  const fromEnv = process.env["TAMAM_TEST_DATABASE_URL"];
  if (fromEnv) return { url: fromEnv, stop: () => undefined };
  const name = `${process.env["TAMAM_TEST_CONTAINER_PREFIX"] ?? "tamam-s0-test"}-${randomBytes(4).toString("hex")}`;
  const password = randomBytes(12).toString("hex"); // generated per run, never stored
  execFileSync("docker", ["run", "-d", "--rm", "--name", name, "-e", `POSTGRES_PASSWORD=${password}`,
    "-p", "127.0.0.1::5432", "postgres:16", "-c", "fsync=off", "-c", "full_page_writes=off"], { stdio: "pipe" });
  const stop = () => { try { execFileSync("docker", ["rm", "-f", name], { stdio: "pipe" }); } catch { /* already gone */ } };
  try {
    const port = execFileSync("docker", ["port", name, "5432/tcp"], { encoding: "utf8" }).trim().split(":").pop();
    const url = `postgres://postgres:${password}@127.0.0.1:${port}/postgres`;
    const deadline = Date.now() + 60_000;
    for (;;) {
      const c = new pg.Client({ connectionString: url });
      try {
        await c.connect();
        await c.query("SELECT 1");
        await c.end();
        break;
      } catch (e) {
        await c.end().catch(() => undefined);
        if (Date.now() > deadline) throw e;
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    return { url, stop };
  } catch (e) {
    stop();
    throw e;
  }
}

/** Create a fresh, migrated database on the server; returns a connected superuser client. */
export async function freshDatabase(serverUrl: string): Promise<{ client: pg.Client; url: string; drop(): Promise<void> }> {
  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  const db = `tamam_test_${randomBytes(5).toString("hex")}`;
  await admin.query(`CREATE DATABASE ${db}`);
  const u = new URL(serverUrl);
  u.pathname = `/${db}`;
  const client = new pg.Client({ connectionString: u.toString() });
  await client.connect();
  await migrate(client);
  return {
    client,
    url: u.toString(),
    async drop() {
      await client.end();
      await admin.query(`DROP DATABASE ${db} WITH (FORCE)`);
      await admin.end();
    },
  };
}

/** Vitest globalSetup: one container per package test run, exposed via `provide`. */
export async function vitestGlobalSetup({ provide }: { provide: (key: "pgUrl", value: string) => void }): Promise<() => void> {
  const server = await startPostgres();
  provide("pgUrl", server.url);
  return () => server.stop();
}

declare module "vitest" {
  export interface ProvidedContext { pgUrl: string }
}
