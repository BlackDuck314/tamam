/**
 * Deploy-time ops for the flow runtime (S1-25). graphile-worker's schema is installed by the DATABASE OWNER (the deploy
 * role that runs `@tamam/db` migrations), never by the app. The app role (`tamam_app`) gets exactly one capability:
 * `flow.add_step_job`, a SECURITY DEFINER wrapper owned by the installer. The running runtime has no install path.
 *
 * Order in a deployment: `migrate()` (packages/db) → `installFlowWorker()` → start services. Runbook:
 * infra/runbooks/README.md § "flow worker install".
 */
import { Logger, runMigrations } from "graphile-worker";
import type pg from "pg";

export const STEP_TASK = "flow.step" as const;

export class OpsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpsError";
  }
}

const quiet = new Logger(() => () => undefined);

/** Install (or upgrade) graphile-worker and the app's scheduling wrapper. Refuses unless connected as the DB owner. */
export async function installFlowWorker(ownerPool: pg.Pool): Promise<{ installedBy: string }> {
  const c = await ownerPool.connect();
  let who: string;
  try {
    const { rows } = await c.query<{ who: string; owner: boolean }>(
      `SELECT current_user AS who,
              (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)
              OR pg_has_role(current_user, (SELECT datdba FROM pg_database WHERE datname = current_database()), 'MEMBER') AS owner`);
    who = rows[0]!.who;
    if (!rows[0]!.owner) throw new OpsError(`installFlowWorker must run as the database owner (deploy role), not ${who}`);
  } finally {
    c.release();
  }
  await runMigrations({ pgPool: ownerPool, logger: quiet });
  const c2 = await ownerPool.connect();
  try {
    // graphile's private tables are RLS-locked to their owner. The app role gets exactly one capability: add a
    // `flow.step` job, through a SECURITY DEFINER wrapper (no general queue access).
    await c2.query(`CREATE OR REPLACE FUNCTION flow.add_step_job(payload json, run_at timestamptz, job_key text) RETURNS void
        LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS
        $f$ SELECT graphile_worker.add_job('${STEP_TASK}', payload, run_at => run_at, job_key => job_key, max_attempts => 5) $f$;
      REVOKE ALL ON FUNCTION flow.add_step_job(json, timestamptz, text) FROM PUBLIC;
      GRANT EXECUTE ON FUNCTION flow.add_step_job(json, timestamptz, text) TO tamam_app;`);
  } finally {
    c2.release();
  }
  return { installedBy: who };
}
