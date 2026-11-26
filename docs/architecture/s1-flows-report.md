# Sprint 1 flow runtime + email/scheduling report (S1-13, S1-12)

Branch `s1-modes`, built on `main` at `9ce9efd` (S0, safety core, workspace shell). Every box below is proved by a
command that runs locally (Node 22, pnpm 10, Docker for a throwaway `postgres:16`, cached Chromium for the E2E).
Test containers are named `${TAMAM_TEST_CONTAINER_PREFIX}-*`; this work used `tamam-modes-test`, and every container
was removed after its run. All data is fictitious (fixture v1, `example.test`).

**PENDING-REAL** marks anything that has only run against TotulSim. No real Totul tenant call, LLM call, cloud
resource or GitLab action was made. Everything reaches Totul through `@tamam/totul-port`, so the swap is mechanical,
but it is not proven.

## Whole-workspace gates (fresh clone)

On a fresh `git clone --branch s1-modes` at `6d56c5c` (the last code commit; this report was added after it), all of
these exited 0:

```
pnpm install --frozen-lockfile && pnpm -r lint && pnpm -r typecheck && pnpm -r --workspace-concurrency=2 test
(cd apps/web && pnpm test:e2e)
gitleaks detect --no-banner --redact        # no leaks found
```

Unit and integration totals: canonical 18, db 22, templates 3, arch 6, policy-rules 9, totul-port 5, audit 28,
core-policy 20, totul-sim 26, composer 6, flow-runtime 20, safety-core 33, web 69. That is 265 tests, 0 skipped,
0 failed. Web E2E: 2 files, 11 tests passed (shell 8, email 3). Rolodex p90 was 34.8 ms.

Proof commands used below:

- `F` = `pnpm --filter @tamam/flow-runtime test` (`services/flow-runtime/test/flow.test.ts`)
- `SC` = `pnpm --filter @tamam/safety-core-tests test` (`tests/safety-core/test/s1-12-calendar.test.ts` and the S1-03 file)
- `C` = `pnpm --filter @tamam/composer test` (`services/composer/test/*.test.ts`)
- `W` = `pnpm --filter @tamam/web test` (`apps/web/test/email.test.tsx`)
- `E2E` = `cd apps/web && pnpm test:e2e` (`apps/web/e2e/email.e2e.ts`, global setup starts Postgres and the sandbox composer API)

## S1-13 Flow model, versions and runtime v0

Code: `services/flow-runtime` (definition, runtime, ports), `packages/templates`, migration
`packages/db/migrations/0005_flow.sql`, plus extensions to `core-approval`, `core-actor` and `core-verifier`.

### Backlog acceptance criteria

- [x] **Flow schema (closed catalogue) validated.** There are five block kinds: trigger (`person.joined`,
  `course.completed`), wait (days), condition (`not_completed`), action (`mail.send_template`, `notify.owner`) and
  approval (standing; approvers `owner`, `manager(owner)`). Unknown kinds, ops, keys or triggers are rejected, and so
  are free-typed recipients (only `trigger.person`, INV-2), off-site template links, missing approvals, and orphan or
  cyclic chains. Proof: `F` › "flow schema: closed catalogue" (1 accept and 7 reject cases).
- [x] **Immutable versions (edit → new version, T-AU-08).** A DB trigger rejects UPDATE of definition/hash/identity
  and any DELETE (`INV-11`). An edit saves v2 while v1 stays `active`. Proof: `F` › "T-AU-08: a version is immutable…".
- [x] **Dry run makes zero Actor calls (FR-AU-6).** It renders 6 messages for 3 joiners. There are 0 `ops.actor_ops`
  rows and 0 Sim write calls. Proof: `F` › "dry run renders every message…".
- [x] **Activation seals a standing approval over the version hash and verifies registration.** The approval has
  `kind = standing` and `op = flow.activate`, and its `content_sha256` equals the version's `sha256` (SHA-256 of the
  JCS definition). The approvers are Noor and Karim (policy R-FLOW-001), and the sign-off uses the existing fixed
  control. `activate` binds the seal, retires the previous live version and registers the triggers.
  `verifyRegistration` reads them back and emits `flow.registration_verified`. Proof: `F` › "activation seals a
  STANDING approval…".
- [x] **Any edit needs a new approval.** v2 cannot run under v1's seal: the Actor refuses with `missing_seal`.
  Activating v2 needs a new standing approval over v2's hash, and v1's seal cannot activate v2. After v2 is live,
  v1 is `retired` and its envelopes are refused. Proof: `F` › "T-AU-08…".
- [x] **`person.joined` sends the invite once per idempotency key across a forced restart (T-RT-01).** A fault is
  injected after the Actor sent but before the step committed. A brand-new runtime on a new pool then picks up the
  graphile retry. The result is still 1 Sim send, 1 `actor.op.accepted` and 1 op row with key
  `<flow>:v1:per_hadi:a1`, and the step ends `done`. Proof: `F` › "T-RT-01…".
- [x] **Rate limit pauses the flow (FR-AU-12).** With `sends_per_day: 1` and two joiners, 1 mail is sent, the
  version goes `paused`, an `ops.alerts` `flow.rate_limited` row is written and the second step is `held`. Proof: `F`
  › "exceeding sends_per_day pauses…".

### Items from the build brief

- [x] **graphile-worker durable timers keyed by (flow, version, person, step).** `flow.run_steps.idempotency_key` =
  graphile `job_key` = `<flow_id>:v<version>:<person>:<step>`. Jobs are added in the same transaction as the step row
  through a SECURITY DEFINER wrapper `flow.add_step_job`, which is the app role's only access to the queue. Proof: `F`
  (the op's idempotency key is asserted in "person.joined…" and "T-RT-01").
- [x] **`person.joined` from TotulSim directory events → week-1 invite via `mail.send_template` through the flow gate
  with a signed completion token in the link.** The signed Sim webhook is verified, and a replayed delivery is
  rejected (`flow.webhook_rejected` replay). The person comes from confirmed brain facts and the start date from the
  directory read port. The invite is due on day 1 at 09:00 Asia/Dubai, and the sim clock proves nothing is sent
  before then. The Actor accepts the `svc:flow-gate` envelope. The link is `https://course.example.test/?t=<token>`
  from `@tamam/completion` `issueToken` (jti recorded). Proof: `F` › "person.joined (signed Sim directory webhook)…",
  which also runs `verifyOp` → `verify.ok` and shows `flow.step.late` with `delay_ms`.
- [x] **Week-3 "not completed" reminder at most once.** At +21 days the reminder fires once. Re-firing the step,
  re-running the worker or re-triggering the person sends nothing more. Proof: `F` › "the week-3 'not completed'
  reminder fires once…".
- [x] **`course.completed` → notify the owner.** A real token taken from the sent invite is redeemed with
  `@tamam/completion` `redeem`, which leads to `onCourseCompleted`, which records `flow.completions`, which runs
  `notify.owner`. Exactly one `flow.notifications` row is written for `per_noor`, even with a duplicate event. That
  person's week-3 condition is `skipped`, so no reminder is sent. Proof: `F` › "course.completed (valid signed
  token)…".
- [x] **Sim clock for tests.** `SimClock` (`src/ports.ts`) drives both the runtime and graphile. The worker runs with
  `useNodeTime` and tests fake only `Date`.
- [x] **Payroll refused at save, activate and run (policy engine reused).** At save, `decide()` refuses with
  R-DOM-001 and names the owner (`per_leila`); no version row is stored. At activate, a payroll version inserted
  straight into the DB is refused with R-DOM-001 and no approval is created. At run, a payroll version forced live
  with a forged sealed standing approval is still refused by the per-step policy gate (R-DOM-001), with 0 sends.
  Proof: `F` › "payroll is refused at save…", "a payroll version smuggled…", "…forced live with a forged seal…".
- [x] **All audit in the same transaction.** An injected failure on the `flow.step.scheduled` audit insert rolls
  back the run, its steps and its graphile job, and the next attempt succeeds. The tenant chain verifies. Proof:
  `F` › "audit is in the same transaction…". Each state change and its audit event share one `withTenant`
  transaction. Policy decisions, token issue and Actor ops are separate transactions owned and audited by their own
  services.
- [x] **The Actor reuses the safety core, with no second path.** Flow-gate ops go through the same `createActor`.
  It checks that the approval is standing, sealed and bound to the envelope's flow version, and that the version is
  active and carries that approval. The op must be in the version's catalogue, and the content must be a rendering of
  one of the version's sealed templates (`@tamam/templates.matchTemplate`), which blocks injected text and foreign
  links. It also checks the hash against the envelope, the allow-list, idempotency and the brakes. The DB backstop
  `ops.check_actor_op_seal` is now kind-aware. Proof: `F` and `SC` (S1-03 file, "S1-13 tightening").

### PENDING-REAL / open for S1-13

- [ ] **PENDING-REAL: joiner detection from the real directory** (webhook or `changesSince` poll, S0-03) and the
  invite sent to a pilot mailbox under the standing approval (S1-20).
- [ ] **PENDING (S1-07):** completion should become a confirmed brain fact (`system:completion`). v0 writes
  `flow.completions`. `BrainRead` reads confirmed facts from Postgres directly until the brain service client exists.
- [ ] **PENDING (S1-14):** the designer/drafter producing definitions. The schema validator here is the gate it must
  pass.
- [ ] **Not built:** the monthly `report.compile` block (§8.3) is not in the v0 catalogue.

## S1-12 Composer + scheduling assistant

Code: `services/composer` (ports, fakes, slot finder, service, sandbox HTTP API), `apps/web/src/email/*`,
`FxApprovalFrame` (extended), and `calendar.create_event` in `core-approval` / `core-actor` / `core-verifier`.

### Backlog acceptance criteria

- [x] **Recipients only via the brain picker.** The API takes brain person ids only. A typed address fails id
  validation (400), and an unknown id is refused before policy (422), so no approval is created. In the UI, typed
  text is only a search: Enter on `karim.mansour@example.test` adds no chip, and chips come only from listbox
  candidates. Addresses are re-resolved server-side from confirmed brain facts, and the approval service re-checks
  them against the decision's ids (INV-2). Proof: `C` › "recipients only via the brain picker"; `E2E` › "To accepts
  people from the picker only". **The picker is the FAKE `RecipientDirectory` port over fixture v1 (PENDING S1-07).**
- [x] **Tam drafts the body.** `Drafter` port with `StubDrafter` (deterministic, no model call). The draft is
  editable, and the "Tam draft · edited by you" chip shows when it was changed. Proof: `C` › "draft → seal → send";
  `E2E` › "Tam drafts the body…". **PENDING: the real drafter behind the model gateway (S1-06).**
- [x] **Send seals the final content.** The sealed hash equals `mailContentHash` of the edited final text. The E2E
  recomputes it from what is on screen and compares it with the frame's `data-hash`. Any edit after review discards
  the pending approval. A second press returns 409 and there is still 1 Sim send. Proof: `C`, `E2E`.
- [x] **3 conflict-free slots from free/busy.** `findSlots` is pure: Asia/Dubai working hours, Mon–Fri, 30 min,
  spread ≥ 2 h. The input is TotulSim `calendar.freeBusy` for Noor plus the recipients. Each slot is asserted against
  every busy block, and a booked slot disappears from the suggestions. Proof: `C` › "slots.test" (3) and
  "scheduling assistant…"; `E2E` (3 chips: Tue 10:00 / 12:00 / 14:00).
- [x] **Send invite creates one verified event.** `calendar.create_event` follows the same path as `mail.send`:
  policy R-CAL-001, then a one-shot approval sealing `eventContentHash` over organizer, attendees, title, start/end and
  location (room id, or null for the tenant video call), then the fixed control, envelope, Actor
  (`calendar.createEvent`, idempotent) and Verifier read-back (`verifyOp` → `checkEvent`). Proof: `SC` › "a sealed
  invite creates exactly one event…" (1 create, retry deduplicated, `verify.ok`); `C` (the audit sequence through
  `verify.ok`); `E2E` › "Send invite → … verified".
- [x] **External recipient refused.** A non-tenant attendee gets policy R-CAL-002 (and R-MAIL-002 for mail, from
  S1-02). The approval service refuses canonical attendees that differ from the decided ids, and the Actor refuses an
  attendee that is not on its allow-list even with a valid seal. A moved time, a swapped room or an added attendee
  gives `hash_mismatch` (T-SC-06 for events). Proof: `SC` › "external attendee refused", "T-SC-06 for events".

### Items from the build brief

- [x] **Send and Send invite are FIXED approval components (`FxApprovalFrame`).** Each frame shows the sealed hash
  (with the full value in `data-hash`/title), effect, recipients or attendees, when/where, policy rule and approver.
  Only a `pending` record can be pressed, and the button is disabled under the brakes. Gold appears only in the
  frames and the verified "Tamam —" line. Frames are created by shell code (`src/email`), never by generative output.
  INV-9 stays green. Proof: `W` › "FxApprovalFrame (fixed registry)…"; `pnpm --filter @tamam/arch-tests test`;
  `E2E` checks the frame border colour.
- [x] **Email mode layout** (wireframe 05) has two parts. On the left: composer with To, Cc, Subject, body,
  attachment chip and Tam draft chip. On the right: "Find a time" strip with slot chips (the chosen slot is blue, not
  gold) and the Rules card. Below them: the two fixed frames and the verified line with an Evidence link
  (`#/audit/<seq>` of `verify.ok`).
- [x] **Screenshots** are in `docs/design/build-screens/`: `09-email-picker-freebusy.png`,
  `10-email-approval-frames.png`, `11-email-verified.png`. `06-thread-email-approval-frame.png` and
  `08-killswitch-held.png` were regenerated and now show the composer.
- [x] **CSP holds.** The SPA calls `/api/composer` on the same origin (vite preview/dev proxy). The E2E records no CSP
  violations.

### PENDING-REAL / open for S1-12

- [ ] **PENDING-REAL:** free/busy, send and event creation on the real tenant, and `verify.ok` on a pilot sent item
  and event (S0-01/S0-02).
- [ ] **PENDING (S1-07 / S1-06 / S1-08):** the real brain picker, the real drafter, and the production api. The
  sandbox API (`services/composer/src/server.ts`) is a local harness that runs the Actor in-process with a key
  generated per run.
- [ ] **Partial: attachments.** The chip and the frame show the artefact by name and hash as a reference only.
  `SealedMail` has no attachment field, so attachment bytes are neither sent nor sealed. Needs a port addition.
- [ ] **Partial: rooms.** Location is `roomId` or the tenant video call. The UI always books the video call, and
  there is no room picker yet.

## Decisions taken, deviations and follow-ups

1. **Actor tightening (INV-11).** The flow gate may only issue `mail.send_template` under a *standing* approval, and
   the approval service only *one-shot* ops. The S1-03 test that accepted a `svc:flow-gate` `mail.send` over a
   one-shot seal now asserts refusal (`unsupported_op`). The accepting path is proven in `F`.
2. **Ops schema change.** `ops.actor_ops` gains `content` (rendered content of standing ops) and `flow_version_id`.
   The one-shot unique index is now partial (`WHERE flow_version_id IS NULL`), and the seal trigger is kind-aware.
3. **Template binding.** The Actor re-checks that standing-op content is a rendering of a template in the sealed
   version (`@tamam/templates`, one grammar on both sides). This stands in for §5.3's "flow-version template binding".
4. **Registration without an Actor op.** §8.2 describes an Actor op `flow.register`. Registration is internal state
   (no external effect), so v0 does it in the activation transaction and proves it with the `verifyRegistration`
   read-back. Raise this if the Actor op is wanted for uniformity.
5. **graphile-worker** (`^0.16.6`, new dependency, flow-runtime only). `installWorker()` must run as the schema owner
   (deploy role). The app role gets only `flow.add_step_job`, because graphile's private tables are RLS-locked to
   their owner. Tests use `runOnce`; production uses `run`.
6. **Sim clock and graphile.** `useNodeTime` plus a clock hook that moves Node's `Date`. The sandbox must run the
   worker the same way (offset clock, ADR pending).
7. **A-7 defaults used:** the invite is due on the first day at 09:00 Asia/Dubai (or immediately if that has
   passed), the reminder comes 21 days after the invite, standing approvals last 1 year, `flow.step.late` fires after
   60 s, and the composer uses working hours 09–17 Mon–Fri Asia/Dubai with 30-minute slots. **Dante: A-7.**
8. **`notify.owner` is in-app** (`flow.notifications`, tray), not mail, so it needs no Actor op.
9. **Saving a flow records a policy decision** (`flow.activate`, audited). A refused save emits `flow.save_refused`.
10. **Migration number.** `0005_flow.sql` may collide with a `0005_*` from the platform worktree. Renumber at merge;
    the order only needs to come after `0004_ops.sql`.
11. **Ports to wire later.** `BrainRead` (flow-runtime) and `RecipientDirectory` move to the S1-07 brain service.
    `Drafter` moves to the S1-06 gateway or Composer worker. `ActorPort` moves to the `core` queue in front of the
    Actor process. The composer sandbox API is replaced by the S1-08 api routes `/api/composer/*` (the same contract
    is a fine starting point).
12. **Shell E2E.** `DEMO_APPROVAL` was removed. The kill-switch test now asserts "Review send" is disabled under the
    brakes (the frames themselves are disabled under the brakes, proved in `W`).
13. **Reconciler for events** is still partial (S1-16 note): the port has no "events created by the write identity
    since T" read.
14. **No push or merge.** Nothing was pushed or merged, and no real Totul, LLM, cloud or GitLab action was taken.
