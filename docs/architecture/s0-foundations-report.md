# Sprint 0 foundations report (S0-07, S0-09, S0-10, S0-11)

Branch `s0-foundations`. Every box below is checked by a command that runs locally (Node 22, pnpm 10,
Docker for a throwaway `postgres:16`; the tests start it as `tamam-s0-test-*` on a random localhost port
and remove it afterwards, or use `TAMAM_TEST_DATABASE_URL` in CI).

Whole-workspace gates (all exit 0):

```
pnpm -r lint        # eslint per package + dependency-cruiser (tests/arch)
pnpm -r typecheck   # tsc strict per package
pnpm -r --workspace-concurrency=2 test
gitleaks detect --no-banner --redact            # history
gitleaks detect --no-git --source . --no-banner --redact   # working tree
```

Test totals at the time of writing: canonical 6, arch 4, db 22, totul-port 5, audit 24, totul-sim 26 (87 tests, 0 skipped).

## S0-07 Repo scaffold + GitLab CI skeleton + architecture rules

- [x] **Layout per repo-layout.md.** Built packages: `packages/{canonical,audit,db,totul-port,totul-sim}`,
  `services/core-{actor,policy,approval,verifier,reconciler,brakes}`, `tests/arch`, `fixtures/sandbox/v1`.
  Every other path in the layout has a placeholder README naming the backlog item that builds it.
  Proof: `ls apps services packages tams fixtures tests infra`.
- [x] **`lint`, `typecheck`, `unit` stages green.** `.gitlab-ci.yml` has jobs `eslint-and-arch-rules`, `gitleaks` (lint),
  `typecheck`, `unit` (with a `postgres:16` service). Proof: `pnpm -r lint && pnpm -r typecheck && pnpm -r test`.
  The GitLab pipeline itself has not been run, because nothing was pushed.
- [x] **The dependency-cruiser rule fails a seeded `openai` import into `core-actor`.** Rules are in `.dependency-cruiser.cjs`:
  `inv4-no-llm-client-in-safety-core`, `inv4-no-model-path-in-safety-core`, `inv8-totul-write-only-in-actor`,
  `inv9-controls-not-from-generative` and `no-circular`. The seeded violations are in `tests/arch/fixtures/seeded-repo/`.
  Proof: `pnpm --filter @tamam/arch-tests test`. It asserts that each rule fires on its seed, that `core-actor` is still allowed
  to import `totul-port/write`, and that the real workspace is clean. A further check guards against a vacuous pass:
  the actor's `@tamam/totul-port/write` import must resolve to `packages/totul-port/src/write.ts`.
  ESLint `no-restricted-imports` is a second guard on `services/core-*`.
- [x] **gitleaks on.** It runs as a CI job. Proof: both `gitleaks detect` commands above report "no leaks found".

## S0-10 Audit package: append, hash chain, verify, export

- [x] **`audit.append` runs in-transaction.** It commits with the state change, rolls back with it, aborts the state change when it fails itself,
  and refuses to run outside a transaction (SAVEPOINT guard). Proof: `pnpm --filter @tamam/audit test`, block "audit.append is in-transaction".
- [x] **UPDATE/DELETE are rejected.** BEFORE UPDATE/DELETE and BEFORE TRUNCATE triggers fire even for the table owner. The service role
  has EXECUTE only on `audit.head/insert_event/put_body` and gets "permission denied" on direct DML. `insert_event`
  refuses a forged head. Proof: the same command, block "audit.events is insert-only".
- [x] **Hash chain.** `hash = SHA-256(prev_hash || JCS(row without hash))`, genesis = 32 zero bytes, with seq taken under a per-tenant
  advisory xact lock. 3 connections × 8 concurrent appends produce one valid chain. Proof: `test/store.test.ts` "serialises concurrent appenders".
- [x] **Verify detects a tampered row.** On the DB it catches a payload rewritten with the trigger disabled (`hash_mismatch` at that seq) and a deleted row (`seq_gap`).
  In the unit tests it catches edits, re-hashed forgeries (`prev_link`), reordering and a flipped `sim` flag. Proof: `pnpm --filter @tamam/audit test`.
- [x] **JSON/CSV export (T-SC-12 unit).** `toJson/toCsv` plus `fromJson/fromCsv`. Both formats round-trip and still verify offline, and a tampered
  export fails. Proof: `test/chain.test.ts` "export".
- [x] **Message bodies are outside the chain.** They live in `audit.bodies` (CHECK `sha256(body) = sha256`) and only `body_sha256` is chained.
  Deleting (redacting) a body leaves the chain valid. Proof: "message bodies stay outside the chain".

## S0-11 Totul port interfaces + TotulSim skeleton + contract tests

- [x] **Interfaces per §7 with read/write split entry points.** The entry points are `@tamam/totul-port/read`, `/write`, `/webhooks`, `/adapter` and `/contract`,
  covering directory, mail, calendar, files, notes, vps-deploy (`TotulVpsRead.current` is in read; deploy/rollback are in write),
  security-evidence and webhooks. `/write` and `/adapter` can only be imported from core-actor and totul-sim
  (rule `inv8-totul-write-only-in-actor`). Proof: `pnpm --filter @tamam/totul-port test` ("cover every capability…") and `pnpm --filter @tamam/arch-tests test`.
- [x] **Every method's real mapping is marked [A] in TSDoc.** A test parses the interface files with the TypeScript compiler API
  and fails on any method that lacks `Real mapping: [A]`. Proof: `pnpm --filter @tamam/totul-port test`.
- [x] **TotulSim implements the required capabilities:** directory, mail read/send, calendar free/busy/create, and deploy to sim-sites.
  It also implements files, notes, evidence and HMAC webhooks with replay protection. Proof: `pnpm --filter @tamam/totul-sim test`.
- [x] **Contract suite green against Sim.** `runTotulContract(name, harness, { readOnly })` comes from `@tamam/totul-port/contract`
  (17 tests). It checks seal-hash mismatch, idempotency and idempotency-conflict, the slot allow-list, and rollback. Proof: `test/contract.test.ts`.
- [x] **Every Sim call writes `sim=true`.** Each call (reads, writes, failures, webhook checks) is recorded as `SimCall{sim:true}` and passed to the
  recorder. Wired to `@tamam/audit`, it produces chained events with `sim=true` that verify. Proof: `test/sim.test.ts` and `test/audit-recorder.test.ts`.

## S0-09 Brain schema v0 + migrations + sandbox fixture v1

- [x] **§5.1 tables and RLS migrated.** `packages/db/migrations/0003_brain.sql` covers entities, facts, permission_sets, aliases and
  `v_confirmed_facts`, with RLS on `tenant_id` via `app.tenant_id`. With no tenant set, a query returns no rows. Cross-tenant writes are rejected, and the app role has no DELETE.
  Proof: `pnpm --filter @tamam/db test`, blocks "migrations" and "row-level security".
- [x] **A fact without provenance is rejected (T-BR-04).** The tests reject a NULL source, a source that is not a provenance reference
  (constraint `facts_source_is_provenance`), a NULL observed_at, a confirmed fact without a confirmer, and a model fact confirmed by a system identity.
- [x] **The policy role can select only `v_confirmed_facts` (T-BR-03).** `tamam_policy` gets "permission denied" on facts, entities,
  permission_sets, aliases and audit.events. Its only grant in `information_schema` is SELECT on the view. It sees only confirmed facts,
  and only for its own tenant.
- [x] **The fixture loads ≈40 people, 3 joiners and the payroll owner in under 2 s.** `fixtures/sandbox/v1/sandbox.yaml` is fictitious and uses `@example.test`.
  It has 40 people, joiners Yusuf Rahman, Mira Sabri and Hadi Mourad, Leila Farouk as payroll owner,
  Noor Haddad holding `rol_training_lead`, and Karim Mansour as `manager_of` Noor. It loads as `tamam_app` under RLS. Measured load time is about 20–40 ms
  (51 entities, 169 facts), and the test asserts under 2000 ms.

## Deviations and open points

1. **Migrations runner.** It is a tiny ordered SQL runner, not graphile-migrate (repo-layout §2). The SQL files are plain and can switch later.
2. **No Turborepo yet.** The workspace uses `pnpm -r`. Turborepo can be added when build caching matters.
3. **TotulSim state is in memory.** It is not in Postgres `sim.*` tables (§7.2). Deploy writes real files into a sites dir. The clock port and side-panel HTTP endpoints are deferred.
4. **The DB trusts the client-computed audit hash.** JCS is not available in SQL, so a wrong hash is caught by verify, not at insert. This needs a scheduled
   chain-verify job, which is not yet a backlog item.
5. **The policy engine will need permission sets.** FR-PO-1 / S1-02 depends on them, but S0-09 restricts `tamam_policy` to `v_confirmed_facts`. Proposal: add a
   `brain.v_permission_sets` view grant in S1-02. **Decision needed (Daedalus).**
6. **Interface refinements vs the §7 sketch, all still [A]:** `TotulVpsRead` replaces `Pick<TotulVpsDeploy,'current'>`, webhooks take
   `Uint8Array`, evidence takes a minimal `EvidenceEvent`, and the port adds `TotulError` codes and `mailContentHash/eventContentHash`.
   The doc was not changed because the code refines it rather than contradicting it.
7. **Audit `env` check allows `dev` and `ci`** in addition to pilot/sandbox/test.
