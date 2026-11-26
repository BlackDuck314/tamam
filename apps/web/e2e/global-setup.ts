/**
 * E2E global setup: a throwaway Postgres (Docker, `${TAMAM_TEST_CONTAINER_PREFIX}-*`) with the sandbox composer API
 * (fixture v1 + TotulSim + Actor + Verifier, services/composer) on 127.0.0.1:4318. `vite preview` proxies `/api` to it.
 */
import type { Server } from "node:http";
import { createSandbox } from "@tamam/composer";
import { listen } from "@tamam/composer/server";
import { freshDatabase, startPostgres } from "@tamam/db/testing";

export default async function setup(): Promise<() => Promise<void>> {
  const pgServer = await startPostgres();
  let server: Server | undefined;
  let db: Awaited<ReturnType<typeof freshDatabase>> | undefined;
  try {
    db = await freshDatabase(pgServer.url);
    const sb = await createSandbox(db.client);
    server = await listen(sb.composer, Number(process.env["TAMAM_COMPOSER_PORT"] ?? 4318));
  } catch (e) {
    pgServer.stop();
    throw e;
  }
  return async () => {
    await new Promise<void>((r) => server?.close(() => r()));
    await db?.drop();
    pgServer.stop();
  };
}
