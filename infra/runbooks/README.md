# infra/runbooks

Placeholder from the S0-07 scaffold (layout per docs/architecture/repo-layout.md). Built in S0-08.

## Flow worker install (S1-25)

graphile-worker's schema is a deploy step run by the **database owner** (the deploy role that applies
`packages/db/migrations`), never by a running service:

1. `migrate(ownerClient)` from `@tamam/db` (applies `NNNN_*.sql`).
2. `installFlowWorker(ownerPool)` from `@tamam/flow-runtime/ops`. It refuses unless the connection is the database
   owner (or superuser), installs/upgrades `graphile_worker`, and (re)creates `flow.add_step_job`, the SECURITY DEFINER
   wrapper that is the app role's only queue capability.
3. Start services with the app login (member of `tamam_app`).

Proof: `pnpm --filter @tamam/flow-runtime test` › `test/ops.test.ts`.
