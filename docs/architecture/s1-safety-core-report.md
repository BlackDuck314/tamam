# Sprint 1 safety core report (S1-01, S1-02, S1-03, S1-04, S1-15, S1-16, S1-22)

Branch `s1-safety-core-2`. Every box is proved by a command that runs locally (Node 22, pnpm 10, Docker for a throwaway
`postgres:16`, or `TAMAM_TEST_DATABASE_URL`). Test containers are named `${TAMAM_TEST_CONTAINER_PREFIX:-tamam-s0-test}-*` and
removed after each package run. All data is fictitious (`example.test` addresses, fixture v1).

**PENDING-REAL** marks anything that has only run against TotulSim. The real Totul tenant (D-010, S0-01/S0-02) was not
available, and no real-tenant call was made. The safety core reaches Totul only through `@tamam/totul-port`, and the
contract suite (`packages/totul-sim/test/contract.test.ts`) is what the real adapter must pass. The swap is therefore
mechanical, but it is not yet proven.

Whole-workspace gates. On a fresh clone of `s1-safety-core-2` at `dde4eed` (last code commit; this report was added after it), all of these exit 0:

```
pnpm install --frozen-lockfile && pnpm -r lint && pnpm -r typecheck && pnpm -r --workspace-concurrency=2 test
gitleaks detect --no-banner --redact        # no leaks found
```

Test totals: canonical 18, db 22, arch 4, policy-rules 9, totul-port 5, audit 28, core-policy 20, totul-sim 26,
safety-core 28. That is 160 tests, 0 skipped, 0 failed.

## S1-01 Canonical hashing + seal library

- [x] **JCS golden tests.** Proof: `pnpm --filter @tamam/canonical test` (`golden.test.ts`: RFC 8785 vectors, RFC 8032 Ed25519 vector; `canonical.test.ts`).
- [x] **Ed25519 envelope sign/verify.** Proof: same command, `seal.test.ts`. It covers round-trip, key-order independence, tamper / swapped signature / relabelled issuer, unknown key and malformed input.
- [x] **The same package is used by approval and actor.** `services/core-approval` signs with `signEnvelope` and `services/core-actor` verifies with `verifyEnvelope`, both from `@tamam/canonical/seal`. Proof: `grep -n "@tamam/canonical/seal" services/core-approval/src/index.ts services/core-actor/src/index.ts`, plus every S1-03 test that round-trips an envelope (`pnpm --filter @tamam/safety-core-tests test`).

## S1-02 Policy engine v0

- [x] **YAML rules for `mail.send`, `calendar.create_event`, `flow.activate`, `mail.send_template`.** Proof: `pnpm --filter @tamam/policy-rules test` ("covers the four S1-02 action types").
- [x] **External recipient refused.** Proof: `pnpm --filter @tamam/core-policy test` ("refuses an external recipient", R-MAIL-002).
- [x] **Payroll domain refused with rule ID via a direct call (T-PO-02 unit).** Proof: the same command ("T-PO-02 (unit, direct call)", R-DOM-001, payroll owner named).
- [x] **Decisions record the policy and permission versions.** Proof: the same command ("recording policy + permission versions", "uses the latest permission-set version").
- [x] **No LLM import.** Proof: `pnpm --filter @tamam/arch-tests lint` (dependency-cruiser `inv4-*` over `services/core-*`) and `evaluate.test.ts` "INV-4".

## S1-03 Approval service + Actor + Verifier for `mail.send`

Code: `services/core-approval`, `services/core-actor`, `services/core-verifier`. Tests: `tests/safety-core/test/s1-03-mail-send.test.ts`.
Proof for every line below: `pnpm --filter @tamam/safety-core-tests test` (block name in brackets).

- [x] **The sealed send executes once (idempotent).** A retried envelope returns the same external ref, and the Sim records exactly one send. ["executes a sealed send, and a retried envelope returns the same ref without a second send"]
- [x] **One hash (Daedalus decision a).** Approval seals `mailContentHash({from,to,cc,subject,body})` from `@tamam/totul-port`. The Actor recomputes the same function, and TotulSim checks it again. ["one hash (decision a)"]
- [x] **Hash mismatch refused (T-SC-06).** Changed content is refused and nothing is sent. An edited envelope hash fails its signature. ["T-SC-06: …" ×2]
- [x] **Missing seal refused (T-SC-07).** A pending approval cannot be issued. A directly signed envelope over a pending or non-existent approval is refused with `missing_seal`. The DB trigger also rejects any op row whose hash does not match a sealed approval (INV-1 structural). ["T-SC-07: missing seal", "the DB backstop…"]
- [x] **Expired seal refused (T-SC-07).** The envelope `exp` is capped at the seal expiry, and an envelope that outlives its seal is still refused on `seal expired`. ["T-SC-07: expired seal and expired envelope are refused"]
- [x] **Replayed seal refused (T-SC-07).** A second envelope over a consumed one-shot approval is refused, and so is a borrowed idempotency key. ["T-SC-07: a replayed seal…"]
- [x] **Non-allow-listed recipient refused (T-SC-08).** A recipient outside `ops.actor_allowlist` is refused even with a valid seal. A `recipient_domain` entry admits the domain. ["T-SC-08: …"]
- [x] **The Actor rejects every identity except approval and the flow gate (T-ARCH-02).** A validly signed `svc:api` envelope is refused with `caller_not_allowed`. Envelopes with an untrusted key, a forged key under the approval kid, or a relabelled issuer are refused with `bad_envelope`. A `svc:flow-gate` envelope is accepted. Unauthenticated refusals are audited on the reserved `_unattributed` chain, never in a tenant chain. ["T-ARCH-02: …" ×2]
- [x] **`verify.ok` on the sent item.** The Verifier reads back through the READ port only (`getSentItem`) and compares sender, recipients, subject and body hash. A lying read-back gives `verify.failed`, and the second failure raises a critical alert plus the hook. ["Verifier (FR-SC-7)…"]
- [x] **Audit events in the same transaction.** An injected failure on the `actor.op.accepted` insert leaves no op row and sends nothing, and the op succeeds once the fault is removed. All chains verify. ["audit is in the same transaction as the op row…", "the tenant chain still verifies…"]
- [x] **Works identically on TotulSim.** Everything above runs on TotulSim.
- [ ] **PENDING-REAL: `verify.ok` on a pilot sent item; the same tests against the real adapter.** Blocked on the Totul tenant and on S0-02, the write identity. `packages/totul-real` is still a placeholder.
- Extra (INV-2): approval refuses canonical recipients that differ from the decided recipient ids. ["INV-2: …"]

## S1-04 Kill switch (brakes)

Code: `services/core-brakes`, plus the Actor's pre-op check. Tests: `tests/safety-core/test/s1-04-brakes.test.ts`.
Proof: `pnpm --filter @tamam/safety-core-tests test`.

- [x] **Engage holds queued and new ops.** Queued ops move to `held`, a draining worker executes nothing, and a new op is recorded and then held at its pre-execute check. Nothing is sent while the brakes are engaged.
- [x] **Within 5 s, measured.** A worker sends 30 queued ops through a slow (40 ms) Totul, and the admin engages mid-queue on a separate connection. Measured on the fresh-clone run: engage committed in 98 ms and the worker stopped 102 ms after engage, with 27 ops held. Asserted: both times are under 5,000 ms, and no send starts after engage commits. Mechanism: engage takes a per-tenant advisory lock exclusively, and the Actor's claim takes it shared. An op already inside the Totul call finishes (at most one per worker).
- [x] **Banner via SSE (stub).** `BrakesFeed` uses LISTEN on `tamam_brakes` and emits `event: brakes` frames for engage and release in under 5 s. Wiring it to the api's SSE fan-out and the UI banner is S1-09/S1-10.
- [x] **Release resumes in order.** Held ops return to `queued` and drain in original `seq` order, and the Sim's sent order matches. Releasing when the brakes are not engaged is a no-op.
- [x] **Audit events.** `brakes.engaged`, `actor.op.held` (one per op), `brakes.released`. The chain verifies.

## S1-15 Completion tokens + endpoint

Code: `services/completion`. Tests: `tests/safety-core/test/s1-15-completion.test.ts`. Proof: `pnpm --filter @tamam/safety-core-tests test`.

- [x] **Invite links carry signed per-joiner tokens.** Each fixture joiner gets a distinct token in `inviteLink(courseSite, token)`. The jti is recorded in `ops.completion_tokens`. The token is `base64url(JCS(claims)).base64url(HMAC-SHA256)` (§8.4).
- [x] **The endpoint rejects unsigned, replayed and expired tokens (T-BP-06).** `POST /c/complete` returns 400 for: unsigned, empty signature, edited claims, a wrong key, garbage, a `null` claims body, a replayed token, an expired token, and a validly signed but never-issued jti. A rejection never consumes a good token. Single use holds under 5 truly concurrent pooled requests: exactly one 204.
- [x] **A valid post emits `course.completed`.** It returns 204 and writes exactly one `course.completed` (actor `system:completion`, correlated to the run). JSON and form-encoded posts both work. Each outcome is audited in the same transaction as `used_at`. Rejections with an unknown tenant go to the `_public` chain.
- [ ] **PENDING (S1-13):** the flow runtime does not exist yet, so nothing calls `issueToken` in a real invite. Also open: `course.completed` → confirmed completion fact → `notify.owner`. The key is a test constant; production uses vault `core/completion/hmac` per course version (ADR-113/116). The edge rate limit on completion posts is a Worker concern.

## S1-16 Reconciler v0

Code: `services/core-reconciler`. Tests: `tests/safety-core/test/s1-16-reconciler.test.ts`. Proof: `pnpm --filter @tamam/safety-core-tests test`.

- [x] **An unexplained Tamam-sender mail planted in the Sim raises `reconciler.unexplained_action` and an alert (T-REC-01).** Two Actor sends are explained. A send planted directly through the Sim write port (no approval) raises one `reconciler.unexplained_action`, one critical `ops.alerts` row, `alert.raised`, and one call to the alert hook (after commit). A rerun does not raise it again. A sent item whose op is only `queued` is not treated as an explanation.
- [ ] **PENDING-REAL: planted mail in the pilot test mailbox.** Needs the tenant.
- [ ] **Partial: events.** The backlog title says "mail + events", but the AC only names mail. The port has no "events created by the write identity since T" read, so calendar reconciliation needs a port addition, best decided after S0-01.

## S1-22 Scheduled chain-verify job + alert

Code: `packages/audit/src/verify-job.ts`, CLI `verify-job-cli.ts`. Tests: `packages/audit/test/verify-job.test.ts`. Proof: `pnpm --filter @tamam/audit test`.

- [x] **Scheduled job.** `.gitlab-ci.yml` job `chain-verify` (stage `ops`) runs `pnpm --filter @tamam/audit chain-verify`, but only from a pipeline schedule with `TAMAM_SCHEDULE=chain-verify`. The schedule itself has to be created in GitLab (CI/CD → Schedules, cron `*/15 * * * *`), plus a masked `TAMAM_DATABASE_URL` for a `tamam_auditor` login. That was not done, because GitLab was out of scope. Host-cron alternative: `*/15 * * * * cd /srv/tamam && TAMAM_DATABASE_URL=… pnpm --filter @tamam/audit chain-verify || <alert-router>`.
- [x] **A tampered row triggers the alert within one cycle.** The test disables the insert-only trigger and edits one payload. One `runChainVerifyJob` call then raises a critical `audit.chain_tamper` alert in `ops.alerts` with `{seq: 3, reason: hash_mismatch}`, calls the hook, records `ops.chain_verifications`, and leaves the other tenant `ok`. The CLI exits 2 and prints `ALERT audit.chain_tamper`. A clean cycle exits 0 with no alert. A swapped retained body is caught (`body_mismatch`).
- [x] **Least privilege.** The job runs as `tamam_auditor` (SET LOCAL ROLE), which can read the chain and write runs and alerts but cannot update events (tested).
- Open: alert delivery beyond `ops.alerts` plus the hook is ADR-120 (channel not decided).

## Decisions followed, deviations and follow-ups

1. **Decision (a), one hash.** Approval seals `mailContentHash` from `@tamam/totul-port`. The Actor and TotulSim compute the same function. `contentHash` (generic JCS) gives the same bytes for mail, but the safety core uses only `mailContentHash`.
2. **Decision (b), v0 DB roles.** `tamam_app` keeps write access on `ops.*`. That covers approval, Actor, brakes, Verifier, reconciler and completion, which all run `SET LOCAL ROLE tamam_app`. T-ARCH-02 is enforced by signed Ed25519 envelopes plus the issuer allow-list (`svc:core-approval`, `svc:flow-gate`), with the DB trigger `ops.check_actor_op_seal` as the INV-1 backstop. **Follow-up:** separate DB roles per service (for example, only the Actor role may write `ops.actor_ops`, and only brakes may write `ops.brakes`). Until then, a compromised `tamam_app` holder can write op rows. It still cannot forge an envelope or get past the seal trigger, and it holds no Totul write credentials.
3. **Test container naming.** `packages/db/src/testing.ts` now honours `TAMAM_TEST_CONTAINER_PREFIX`; the default is unchanged.
4. **New dev dependency** `tsx` (in `@tamam/audit` only) runs the TypeScript CLI on a schedule.
5. **Actor worker model.** `drain` assumes one worker per tenant in v0. Recovery of ops stuck in `executing` relies on Totul idempotency keys. A multi-worker claim (`FOR UPDATE SKIP LOCKED`) belongs with S1-13.
6. **No push or merge.** Nothing was pushed or merged, GitLab was not touched, and no real Totul or LLM call was made.
