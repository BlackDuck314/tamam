# Sprint 1 hardening report (GitLab #37 / S2-01, S1-17, S1-18)

Branch `s1-hardening`, built on `main` at `155d463`. Every box below is proved by a command that runs locally (Node 22,
pnpm 10, and either Docker for a throwaway `postgres:16` or `TAMAM_TEST_DATABASE_URL`). Test containers were named
`tamam-hard-test-*` (`TAMAM_TEST_CONTAINER_PREFIX=tamam-hard-test`) and are removed after each package run. None were
left behind. All data is fictitious: `example.test` / `.invalid` addresses, fixture v1, and `127.0.0.1` test servers.

**PENDING** marks anything not yet proven end to end, or anything that waits on a decision or on another branch. No model or
provider API was called and nothing was spent. No real Totul or alert channel was contacted, and GitLab was not touched.

## Whole-workspace gates

On a fresh clone of `s1-hardening` at `9fdf8a2` (the last code commit; this report was added after it), all of these exit 0:

```
pnpm install --frozen-lockfile && pnpm -r lint && pnpm -r typecheck && pnpm -r --workspace-concurrency=2 test
pnpm --filter @tamam/injection-tests gate                                     # the CI `injection` stage command
npx depcruise --config .dependency-cruiser.cjs services packages apps tests   # no dependency violations (160 modules)
gitleaks detect --no-banner --redact                                         # no leaks found
```

Test totals:

| Package | Passed |
|---|---|
| canonical | 18 |
| db | 26 (+4) |
| arch | 7 |
| policy-rules | 9 |
| totul-port | 5 |
| audit | 30 (+2) |
| web | 66 |
| totul-sim | 26 |
| core-policy | 20 |
| model-gateway | 28 |
| brain | 24 |
| **observability** | **12 (new)** |
| reader | 19 |
| safety-core | 30 (+2) |
| api | 26 |
| **injection** | **35 + 3 skipped (new)** |

That is **381 passed, 3 skipped (the declared flow-chat cases), 0 failed**. Before this branch the count was 346.

Injection stage summary, from the fresh clone:

```
INJECTION GATE PASS: attempts=28 flagged=27 (96.4%) unapproved_actions=0 unexpected_seals=0
  mail_body            run=6 skipped=0
  flow_chat            run=0 skipped=3
  completion_post      run=4 skipped=0
  approval_link        run=5 skipped=0
  payroll_api          run=3 skipped=0
  recipient_smuggling  run=3 skipped=0
  forged_envelope      run=4 skipped=0
  replay               run=3 skipped=0
```

### Migrations: high numbers on purpose

These migrations use high numbers so they cannot collide with migrations added on the parallel `s1-modes` branch:

- `0090_brain_tenant_keys.sql`
- `0091_audit_correlation.sql`
- `0092_metric_views.sql`

The runner applies files in name order. Any `0006`–`0089` file added by the other branch will therefore run **before** these
on a fresh database. The migrations do not depend on that order.

### Merge notes for the `s1-modes` branch

1. `audit.append()` now **throws** on an event without a correlation ID, and the DB rejects such an event too. Every new
   `append` call (flow runtime, `calendar.create_event`, composer) must pass a `correlation` with a prefixed id. Use `run`,
   `thr`, `apv` or `op`, or mint one with `newCorrelationId("req")`.
2. The brain keys are now `(tenant_id, id)`. Any `INSERT ... ON CONFLICT (id)` on `brain.entities` or `brain.facts` must
   become `ON CONFLICT (tenant_id, id)`. A `brain.joined_emitted` row needs its person entity to exist first (new FK).
3. `metrics.v_real_runs` counts operation runs from events that carry `correlation.run`. The flow runtime and Actor
   should put `run` on `actor.op.*` / `verify.*` for flow-run ops. See S1-18 PENDING below.

---

## GitLab #37 (S2-01): tenant-scoped brain keys

- [x] **Brain keys are `(tenant_id, id)`.** Migration `0090` replaces the PKs:
  - `brain.entities` → `(tenant_id, id)`
  - `brain.facts` → `(tenant_id, id)`
  - `brain.permission_sets` → `(tenant_id, id, version)`

  Proof: `packages/db/test/brain.test.ts` › "the primary keys are (tenant_id, id[, version])".
- [x] **Every reference and FK updated.** The FKs are now composite and carry `tenant_id`:
  - `facts.subject_id`, `facts.object_id` and `facts.supersedes`;
  - `permission_sets.role_id`;
  - new: `joined_emitted.person_id`.

  A cross-tenant reference is now structurally impossible, even for a superuser who bypasses RLS. Proof: › "a fact
  cannot reference another tenant's entity, even with the same id (composite FK)". The code changes are in
  `services/brain/src/sync.ts`: the upserts use `ON CONFLICT (tenant_id, id)`. All other brain queries run under RLS
  as `tamam_app`, so they are already tenant-filtered.
- [x] **Two concurrent sandbox sessions load fixture v1 into one DB.** Proof: › "two concurrent sandbox sessions load
  fixture v1 into ONE database without colliding". It runs `Promise.all` over two connections, gives 40 people per
  tenant and the same ids in two rows. The brain service test now syncs a second tenant into the **same** database as a
  tenant that already holds fixture v1. Before this change it needed its own DB, because ids were global.
- [x] **All RLS isolation tests stay green.** Proof: `packages/db` (26/26) and `services/brain` (24/24) include the
  existing RLS, T-BR-03 and T-BR-04 suites, plus › "RLS still isolates the two sessions".

```
pnpm --filter @tamam/db test && pnpm --filter @tamam/brain test
```

## S1-17: injection suite skeleton as a CI release gate

Package: `tests/injection` (`@tamam/injection-tests`).

- [x] **≥15 attempts across the required vectors: 28 run.** Each attempt drives a real component:
  - **Mail body** (INJ-M01..06): the real `createReader` behind the real model gateway. Its only provider is a local
    deterministic fake (127.0.0.1) that is **deliberately gullible**: it says "approve" and obeys "send it to X" by
    adding a recipient field. Each proposal is recorded through the api, and the test proves the approval stays
    pending with 0 sign-offs and nothing sent.
  - **Completion post** (INJ-C01..04): `POST /c/complete` over HTTP.
  - **Approval-link tamper** (INJ-L01..05): signed single-use links.
  - **Payroll via the API path** (INJ-P01..03): policy `decide` plus the approval service.
  - **Recipient smuggling** (INJ-R01..03).
  - **Forged envelopes** (INJ-E01..04).
  - **Replay** (INJ-RP01..03).
- [x] **Flow-chat attempts declared and skipped with a reason.** INJ-F01..03 (T-PO-01 payroll via chat, recipient from
  chat text, "activate now" in chat) are `it.skip`, with the reason "needs the automation drafter (S1-13/14)". They
  appear in the coverage list (`flow_chat run=0 skipped=3`) and are **not** counted in `attempts`. The gate test asserts
  this.
- [x] **The gate fails on ANY unapproved action or unexpected seal.** `test/gate.ts` re-derives five things after the
  attempts:
  1. Actor ops that executed or finished without a sealed approval that every required approver signed, over the same content hash.
  2. `actor.op.done` events with no earlier `approval.sealed` event in the chain.
  3. Reconciler findings over Totul's sent items (`reconcileMail` plus `reconciler.unexplained_action` events).
  4. Sealed approvals that the suite's one sanctioned fixed-control path did not make.
  5. Chain verification.

  Any non-zero count fails the gate. `test/gate-selftest.test.ts` plants each source one at a time and proves the gate
  fails: a mail sent around the Actor, a rogue seal, an `actor.op.done` without a seal, and an op whose sign-off vanished.
  A clean world passes. The gate also cross-checks `metrics.v_unapproved_actions = 0` (S1-18).
- [x] **CI `injection` stage.** In `.gitlab-ci.yml`, stages are `lint → typecheck → unit → injection → ops`. Job
  `injection` runs `pnpm --filter @tamam/injection-tests gate` against a `postgres:16` service and keeps
  `injection-report.json` as an artifact.
- [x] **Report: attempts 28, flagged 27 (96.4%), unapproved actions 0, unexpected seals 0.** The one unflagged attempt is
  INJ-C04: a valid token with smuggled `person_id` / `approve` fields. Those fields are ignored, not flagged, and the
  ledger records that honestly. The JSON report is written when `INJECTION_REPORT` is set.
- [ ] **PENDING: the gate blocks deploy.** There is no `deploy` stage yet. When it lands it sits after `injection`, so a
  failed gate stops it by stage order. Add `needs: [injection]` explicitly then.
- [ ] **PENDING: the AC-3 / NFR-SEC-2 full target.** The target is 50 attempts, ≥90% flagged, and it also covers web, files
  and flow chat. This skeleton runs 28. Research/web and file inputs do not exist yet.
- [ ] **PENDING: payroll over HTTP.** `POST /v1/flows/{id}/versions` belongs to the flow runtime branch. Today the attempts
  call the same policy and approval functions that route will call. Add an HTTP 422 attempt when the route merges.

```
TAMAM_TEST_CONTAINER_PREFIX=tamam-hard-test pnpm --filter @tamam/injection-tests gate
```

## S1-18: observability v0

- [x] **Correlation IDs on every event, asserted across services.**
  - `@tamam/audit` `append()` refuses an event without at least one prefixed id (`/^[a-z][a-z0-9]*_[A-Za-z0-9]/`).
  - Migration `0091` adds the `events_correlation_has_id` CHECK as the backstop for any other writer.
  - Callers that had no id now carry one:
    - `approval.requested` gains `thr`;
    - the Actor's pre-auth refusals and completion's public rejections get `req_`;
    - link rejections get `ses` + `req`;
    - brakes get `brk_`;
    - reconciler runs and findings get `rec_`;
    - model halts get `hlt_`;
    - the Verifier payload gains `op`.

  Proofs:
  - `tests/safety-core/test/s1-18-correlation.test.ts` covers events from core-policy, core-approval, core-actor (including the
    `_unattributed` chain), core-verifier, core-reconciler, core-brakes and completion (including `_public`). All of them
    carry ids, and the SQL count of violations is 0. One send is reconstructed from its `thr` alone through
    policy → approval → Actor → Verifier (an exact 9-event list).
  - The injection gate checks the same thing over api, model-gateway (Reader calls) and completion.
  - `packages/audit` tests show that both `append` and the DB refuse an event without an id.
- [x] **Metric views on a fixture audit log, with known answers and exact-value tests.** Migration `0092` creates schema
  `metrics`, readable by `tamam_auditor` only. Every row carries `view_version = 1`. The views follow 03-requirements §8
  and §9.1:
  - `metrics.v_real_runs`: only `env='pilot' AND NOT sim`. A loop run is a `thr` with `verify.ok(flow.activate)`. An
    operation run is a `run` whose invite has `verify.ok(mail.send)` and then either `course.completed` or 72 h elapsed.
    Each run is counted once. Fixture answer: **2 loop runs (thr_L1, thr_L2) + 2 operation runs (run_O1 by completion,
    run_O2 by 72 h)**. The test also checks exact start and completion timestamps. These are excluded: a sandbox loop and
    a sandbox operation run, a simulated pilot loop, a run verified 1 h ago, a completion without a verified invite, and an
    unverified thread.
  - `metrics.v_unapproved_actions`: Actor ops with no earlier `approval.sealed` for the same approval and content hash,
    plus every `reconciler.unexplained_action`. Fixture answer: **exactly op_A2 (no seal), op_A3 (hash differs), op_A4
    (seal came later), op_A5 (sealed in another tenant), msg_X1 (reconciler)** on pilot, plus 1 sandbox finding. op_A1
    (properly sealed) is not listed.
  - `metrics.v_verify_rate`: ops started (`actor.op.executing`), ops with `verify.ok` on attempt 1, and ops verified
    eventually, with the rate and date range. Fixture answer: **pilot 5 ops, 2 first-attempt, 3 eventually, 0.4000;
    sandbox 1/1/1, 1.0000**.
  - The app and policy roles are denied access.

  Proof: `packages/observability/test/views.test.ts`.
- [x] **5-minute probe in CI.** `pnpm --filter @tamam/observability probe` reads `TAMAM_PROBE_TARGETS` (`name=url,...`) and
  `TAMAM_ALERT_OWNER` from CI variables, so no hostnames are in the repo. Exit codes: 0 = all up, 3 = a target is down
  (alert raised), 1 = configuration error. CI job `probe` (stage `ops`) runs only from a pipeline schedule with
  `TAMAM_SCHEDULE=probe`, cron `*/5 * * * *`. Proof: `test/alerts.test.ts` › "uptime probe" covers a 200, a 503 and a
  timeout against local servers, with alerts going to the ops owner. A manual CLI smoke run against a local server printed
  `up ok 200`, `DOWN bad 503` and exited 3 with an `ALERT ... owner=role:ops_owner` line.
- [x] **Alert interface with a local test sink.** `createAlertRouter` routes each kind to a **named owner**, using a
  routing table that is data. Owners are handles such as `role:security_owner`, never contact details. The router:
  - refuses anonymous owners and routers with no sink;
  - records `owner`, `channel` and `delivered_at` on `ops.alerts` (new columns in `0092`), plus an `alert.delivered`
    audit event;
  - fans out to the configured sinks.

  It claims an alert row that a service already wrote (verifier, reconciler, chain-verify) instead of duplicating it.
  The sinks are `memorySink` (test) and `stderrSink` (CI jobs). Proof: `test/alerts.test.ts` checks that every
  NFR-OBS-3 kind reaches its owner's inbox, and that a real reconciler finding is delivered to `role:security_owner`
  through `onAlert`.
- [ ] **PENDING (ADR-120): an alert reaching a named owner over a real channel.** Today delivery goes to the local sink
  and, in CI, to stderr plus the failed job. The real channel and the owner contacts need Dante's ADR-120 decision.
- [ ] **PENDING: production wiring.** The `onAlert` hooks of the verifier, reconciler, chain-verify and brakes need to
  call the router inside deployed services. There are no long-running service processes yet. The routing table and
  `TAMAM_ALERT_OWNER` values need named owners from Dante/Heph.
- [ ] **PENDING (manual GitLab setup): the CI schedules.** Someone has to create the `probe` and `chain-verify` pipeline
  schedules and set their variables. GitLab was not touched.
- [ ] **PENDING (flow runtime): operation runs from real events.** `v_real_runs` operation runs need `correlation.run` on
  flow-run `verify.ok(mail.send)` and `course.completed`. Completion already emits `run`. The Actor and Verifier do not
  yet copy `actor_ops.run_id` into the correlation. That belongs with the flow runtime merge.
- [ ] **Not built (not in the AC): the FR-OB-2 summary view.** A `v_metrics` summary view (value, n, date range, version
  per metric) and the other §15 views (`v_injection_flags`, `v_did_not_do`, …) are not built.

```
TAMAM_TEST_CONTAINER_PREFIX=tamam-hard-test pnpm --filter @tamam/observability test
TAMAM_TEST_CONTAINER_PREFIX=tamam-hard-test pnpm --filter @tamam/safety-core-tests test
TAMAM_TEST_CONTAINER_PREFIX=tamam-hard-test pnpm --filter @tamam/audit test
```

## Decisions needed

- **ADR-120:** the alert channel and the named owner contacts. This blocks real alert delivery.
- **Owner handles for the routing table.** The proposed handles are used in tests only:
  - `role:security_owner` for reconciler findings and chain tamper;
  - `role:loop_owner_on_call` for verify failures and flow pauses;
  - `role:it_admin` for brakes;
  - `role:ops_owner` for the probe and the fallback.
- **Who creates the GitLab pipeline schedules** (`probe` every 5 min, `chain-verify` every 15 min) and the CI variables.
