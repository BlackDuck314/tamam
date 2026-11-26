# services/flow-runtime

S1-13: flow model, immutable versions, standing approvals per exact version, graphile-worker durable timers and the
flow gate (`svc:flow-gate`). See `docs/architecture/s1-flows-report.md`.

- `src/definition.ts`: closed-catalogue schema (trigger / wait / condition / action / approval), validation, version hash.
- `src/runtime.ts`: save → activate (standing approval through `@tamam/core-approval`) → triggers → steps → Actor.
- `src/ports.ts`: `Clock` (+ `SimClock`), `BrainRead` (v0 reads confirmed facts from Postgres; later the S1-07 brain
  service client), `ActorPort` (v0 in-process Actor; later the `core` queue).

Tests: `pnpm --filter @tamam/flow-runtime test` (Docker `postgres:16`, container prefix `TAMAM_TEST_CONTAINER_PREFIX`).
