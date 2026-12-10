# Sprint 1 resident-Tam runtime + wiring report (S1-10, S1-25)

Branch `s1-runtime`, built on `main` at `4eb5f7f`. Every box below is proved by a command that runs locally (Node 22,
pnpm 10, Docker for a throwaway `postgres:16`, cached Chromium for the E2E). Test containers were named
`tamam-rt-test-*` (`TAMAM_TEST_CONTAINER_PREFIX`) and every one was removed after its run. All data is fictitious
(fixture v1, `example.test`).

**PENDING-REAL** marks anything that has only run against local fakes: the model gateway on its local fake provider,
Letta as a local fake HTTP/SSE server, Totul as TotulSim. No LLM API, Letta server or agent, cloud resource or
GitLab action was touched. This host's own Letta installation was not used.

## Whole-workspace gates (fresh clone)

On a fresh `git clone --branch s1-runtime` at `601e457` (the last code commit; this report was added after it), with `TAMAM_TEST_CONTAINER_PREFIX=tamam-rt-test`:

```
pnpm install --frozen-lockfile && pnpm -r lint && pnpm -r typecheck && pnpm -r --workspace-concurrency=1 test
(cd apps/web && pnpm test:e2e)
```

all exited 0 (`EXIT=0`; no container left behind). The `pnpm install --frozen-lockfile` step reported "Lockfile is up to
date". Unit and integration totals (vitest "Tests N passed"): canonical 18, db 22, tam-runtime-port 4, templates 3,
arch 9, audit 28, policy-rules 9, totul-port 5, tam-runtime 8, totul-sim 26, core-policy 20, model-gateway 28,
brain 24, reader 19, safety-core 33, composer 7, flow-runtime 22, api 32, web 74, scenario 6. That is **397 tests,
0 skipped, 0 failed** (main had 363). Web E2E: 2 files, **12 tests passed** (shell 8, email 4). Vitest prints "something
prevents Vite server from exiting" after the E2E closes; the vite preview child is killed in `afterAll` and the run
exits 0.

Proof commands used below:

- `F` = `pnpm --filter @tamam/flow-runtime test` (`services/flow-runtime/test/flow.test.ts`, `ops.test.ts`)
- `C` = `pnpm --filter @tamam/composer test` (`services/composer/test/composer.test.ts`, world in `test/world.ts`)
- `A` = `pnpm --filter @tamam/api test` (`services/api/test/tam.test.ts`)
- `P` = `pnpm --filter @tamam/tam-runtime-port test`
- `R` = `pnpm --filter @tamam/tam-runtime test` (`letta.test.ts` on `test/fake-letta.ts`, `fake.test.ts`)
- `S` = `pnpm --filter @tamam/scenario-tests test` (`tests/scenario/test/scenarios.test.ts`)
- `ARCH` = `pnpm --filter @tamam/arch-tests test` and `pnpm --filter @tamam/arch-tests lint` (dependency-cruiser)
- `W` = `pnpm --filter @tamam/web test` (`apps/web/test/tam.test.tsx`)
- `E2E` = `cd apps/web && pnpm test:e2e` (global setup starts Postgres and the **sandbox api**, see below)

## S1-25 Wire s1-modes to the platform services

### Acceptance criteria

- [x] **Composer E2E runs against services/api + brain fixture (no fakes in prod path).** The web E2E global setup
  (`apps/web/e2e/global-setup.ts`) now starts `createSandboxApi` from `services/api/src/sandbox.ts`: S1-08 auth
  (dev-local, refused in pilot mode), the S1-07 brain service over fixture v1 (recipient directory and user
  resolution), the S1-06 model gateway (`composer` role) as the drafter, policy, approval, Actor, Verifier and
  TotulSim. The composer routes are mounted at `/api/composer/*` **behind authentication and the `loop_owner` role
  check**; the standalone composer sandbox server was removed. Test code injects the only two non-production pieces:
  the gateway's local fake provider (scripted `{subject, body}` replies) and the FakeRuntime. The browser signs in
  with the dev-local header on every request, including the SSE stream. Proof: `E2E` (email 4 + shell 8 tests);
  `A` › "auth on the Tam and composer routes" (401 unauthenticated, 403 for a person without app access, 403 for an
  unknown email) and "Email mode on the api (S1-25)…" (brain picker → gateway draft `by: "tam"` → seal → approve →
  `verify.ok`, signed off as the signed-in owner with the session id).
- [x] **Flow-runtime tests read joiners via the brain service.** `BrainRead` is now the brain service
  (`brainService(createBrain(…))`, `services/flow-runtime/src/ports.ts`); the direct-SQL `pgBrain` fallback is deleted
  and `brain` is a required option. The test world runs the brain on its own connection. The dry-run test takes its
  joiners from `brain.joiners(…)` (fixture anchor, 30-day window → Hadi, Mira, Yusuf), and every person/owner lookup
  in triggers, steps and dry runs goes through `brain.person`. Proof: `F` › "dry run renders every message for the
  joiners…".
- [x] **dependency-cruiser forbids fakes in prod entrypoints.** New rule `no-fakes-in-prod`: nothing under
  `services|packages|apps/*/src` may import a `src/testing*` or `src/fakes*` module (FakeRuntime, StubDrafter,
  FakeRecipientDirectory, the gateway's fake provider). Test code may. The composer's fakes moved to
  `@tamam/composer/testing`. Proof: `ARCH` › "forbid test doubles in production entrypoints…" (a seeded
  `services/api/src/seeded-fakes.ts` fires twice; a seeded test file does not) and "the real api wiring resolves the
  brain directory, gateway drafter and runtime port, and no double"; `pnpm --filter @tamam/arch-tests lint` (now also
  cruises `apps`) reports no violations.

### Items from the issue text

- [x] **RecipientDirectory → brain service.** `brainRecipientDirectory` (`services/composer/src/directory.ts`) uses
  `brain.searchRecipients` and the new `brain.person` (confirmed person with exactly one confirmed email; title from
  the directory entity). `internal` is computed from tenant domains (deployment config). An address typed into the
  search returns nothing, so it can never become a chip. Proof: `C` › "recipients only via the brain picker"
  (`/people?q=karim.mansour@example.test` → `[]`); `E2E` › "To accepts people from the picker only".
- [x] **Drafter → model gateway (drafter role).** `gatewayDrafter` (`services/composer/src/drafter.ts`) calls the
  gateway's `composer` role with a strict `{subject, body}` schema. The prompt carries names and titles only, never
  addresses. A reply that fails validation after the gateway's repair retry is **needs human** (HTTP 502, no
  invented text). Proof: `C` › "draft → seal → send" (prompt contains "Karim Mansour (Head of People and Learning)"
  and no `@example.test`) and "a draft that fails the schema twice is 'needs human'" (`rt.llm_calls` outcome
  `schema_invalid`, role `composer`).
- [x] **Local composer API → services/api with S1-08 auth.** See the first AC. One composer per signed-in owner,
  sharing one serialised connection. The sign-off uses the signed-in person and session id, not a fixed sandbox user.
- [x] **Course completion → brain confirmed fact (`course.completed`).** `brain.recordCourseCompleted` writes a
  **confirmed** fact `course_completed` (brain predicates are snake_case; the payload says `event: course.completed`)
  with source and confirmer `system:completion`, idempotent per (person, course version), audited as
  `brain.fact_recorded`. The flow runtime records it on `onCourseCompleted`, and the `not_completed` condition now
  reads it with `brain.hasCompleted`. `flow.completions` stays as the runtime's own dedupe record. Proof: `F` ›
  "course.completed (valid signed token)…" (one confirmed fact despite a duplicate event, one `brain.fact_recorded`,
  week-3 condition `skipped`).
- [x] **graphile-worker schema install as DB owner in migrations/ops.** `installFlowWorker(ownerPool)` in
  `@tamam/flow-runtime/ops` refuses unless the login is the database owner (or superuser), then installs or upgrades
  `graphile_worker` and re-creates `flow.add_step_job`. The runtime no longer has an install path. Runbook:
  `infra/runbooks/README.md` § "Flow worker install". Proof: `F` › `ops.test.ts` (a non-owner login in `tamam_app` is
  refused and nothing is installed; owner install is idempotent; the app role can add `flow.step` jobs only through
  the wrapper, and `graphile_worker.add_job` is `permission denied`).

## S1-10 SSE stream + TamRuntime port + Letta adapter + FakeRuntime

### Acceptance criteria

- [x] **Resident Tam per user streams tokens and generative components to the dock.**
  - Port: `packages/tam-runtime-port`. `TamRuntime` = `ensureTam` (one resident Tam per user), `send(turn)` (an async
    stream of a closed `TamEvent` set: `state`, `token`, `component`, `suggestion`, `propose_action`, `end`) and
    `interrupt`. **A runtime cannot emit `done`.** `normaliseEvent` is the gate every adapter output passes: unknown
    types, bad thread ids, non-`Gen*` components (so no controls), oversize specs and address recipients are dropped.
    Proof: `P` (4 tests).
  - api: `GET /v1/tam/stream` (SSE, snapshot first, heartbeat), `POST /v1/tam/messages`, `POST /v1/tam/focus`,
    `POST /v1/tam/interrupt`, all behind S1-08 auth (`services/api/src/tam.ts`, routes in `http.ts`, roles in
    `users.ts`). Proof: `A` › "tokens, a generative component and propose_action…" (exact event order on the wire) and
    "injected runtime output… never reaches the stream".
  - Dock: `apps/web/src/tam/tamStream.ts` (`EventSource` on the same origin, pure reducer, `avatarFor`) wired into
    `App.tsx` / `TamDock.tsx`; the dock's ask box posts turns. Proof: `W` (6 tests); `E2E` › "resident Tam (S1-10)…"
    (the avatar is observed in `thinking`, then three streamed cards, then "Waiting for you"; screenshot
    `docs/design/build-screens/12-dock-tam-stream.png`).
- [x] **Next-step suggestion card per thread.** When the shell focuses a thread it calls `/v1/tam/focus`; the runtime
  answers with one `GenSuggestion` (navigation-only actions: open a mode, Not now) for that thread. The api caches one
  per thread, replays it in the stream snapshot and does not ask again. Proof: `A` › "one next-step suggestion card per
  thread…"; `S` › "thread-opened → next-step card"; `E2E` (the `next-step-card` renders through the generative
  registry).
- [x] **`propose_action` lands in api as a policy request.** The hub turns it into `decide()` (core-policy, audited
  `policy.decided` / `policy.refused`) and streams a `proposal` event with the outcome, rule and approvers. It never
  creates an approval, a seal, an envelope or an Actor op. Proof: `A` (one new `ops.decisions` row, zero new
  `ops.approvals` and `ops.actor_ops` rows; payroll → `refuse` R-DOM-001); `S` (the same invariant for every scenario).
- [x] **Scenario tests pass on FakeRuntime (T-ARCH-03 seed).** `tests/scenario` runs every scenario in `SCENARIOS_V1`
  through the api hub with real policy on Postgres. It checks per-scenario outcomes plus runtime-independent
  invariants: every turn ends, there is never `done`/`verified` from a runtime, specs are `Gen*`, and proposals map
  one-to-one to decisions with no approvals or ops. The suite takes a runtime factory, so any adapter can be added.
  Proof: `S` (6 tests).

### Items from the build brief

- [x] **FakeRuntime for deterministic scenario tests.** `@tamam/tam-runtime/testing` (`FakeRuntime`, `SCENARIOS_V1`):
  scripted raw events pass through the same `normaliseEvent` gate as Letta, so the injection scenario proves what is
  dropped (forged `done`, a `FxApprovalFrame`, an address recipient, a `verified` event). Proof: `R` › `fake.test.ts`.
- [x] **LettaRuntime adapter against Letta's documented server API, tested on a local fake HTTP/SSE server only.**
  `services/tam-runtime/src/letta.ts`: finds the user's agent by tag (`GET /v1/agents/?tags=…`), creates it once
  (`POST /v1/agents/`, persona block, only the three Tam tools, `include_base_tools: false`), streams turns from
  `POST /v1/agents/{id}/messages/stream` (`stream_tokens: true`, SSE `data:` frames, `[DONE]`), assembles chunked
  `tool_call_message` arguments by `tool_call_id`, maps `show_component` / `suggest_next_step` / `propose_action`,
  shows "working" for any other tool without forwarding it, maps `stop_reason` and HTTP errors to `end`, and
  interrupts with `POST …/messages/cancel`. Proof: `R` › `letta.test.ts` (5 tests on `test/fake-letta.ts`).
- [x] **SSE endpoint streaming to the dock; avatar states idle / thinking / working / waiting / done.** See above.
  `avatarFor` maps the open thread's stream state, the rolodex, the Home suggestion and thread liveness.
- [x] **Done-gold driven by the Verifier SSE event, not thread evidence.** The api publishes `verified` only from its
  own composer approve path after `verify.ok` (with the audit `seq` of the `verify.ok` event as evidence), for the
  thread id the Email mode passes. The avatar is `done` only when that event exists for the open thread. Proof: `W` ›
  "no runtime event makes it gold; the api's verified event for THIS thread does"; `A` › "draft → seal → Send with a
  thread id → verify.ok streams `verified`…" (the evidence seq is a `verify.ok` audit row); `E2E` › email "…Send →
  verified" (not gold before Send, gold `rgb(242, 184, 75)` after, toast with the Evidence link; screenshot
  `07-dock-done-gold.png`) and shell "stored thread evidence alone does not turn the dock gold…".
- [x] **INV-9 holds: everything the runtime streams renders only through the generative registry.** Tokens render as
  `GenText`, components as their spec, policy requests as an explanatory `GenText`, suggestions as `GenSuggestion`,
  all through `GenRender` (`itemSpec` in `tamStream.ts`). Proof: `W` › "each dock item is a valid generative spec…"
  and "a control component smuggled into the stream is not shown"; `E2E` (3 streamed items, each inside
  `[data-registry="generative"]`, 0 buttons); the INV-9 dependency rule stays green (`ARCH`).

### PENDING-REAL / open

- [ ] **PENDING-REAL: LettaRuntime against a real, version-pinned Letta server** (App Server with JWT auth on our
  host, ADR runtime §4.1). Not proven: agent creation on that version, tool registration (the api serving
  `propose_action` / `show_component` / `suggest_next_step` over MCP, so the agent's tool calls reach us), a live
  streamed turn, cancel semantics, and measured RSS per agent (open question 6). The adapter uses only documented
  endpoints, but field names can drift between Letta releases.
- [ ] **PENDING-REAL: the drafter on a live model** behind the gateway (`composer` role → DeepSeek/Kimi). Only the
  local fake provider has answered.
- [ ] **PENDING-REAL: the scenario suite on LettaRuntime + live model** (T-ARCH-03 full). The suite is parameterised
  for it.
- [ ] **PENDING-REAL (unchanged): Totul** free/busy, send, event creation and `verify.ok` on the real tenant.
- [ ] **Not built: build-mode worker (grok-build ACP)** from the same ADR. Out of scope for S1-10.
- [ ] **Open: thread context for Letta.** A turn carries `[thread thr_…]` in the message text. Letta conversations
  per thread/mode (ADR §4.1 "each workspace mode is a conversation") should replace this once the pinned version is
  chosen.

## Decisions taken, deviations and follow-ups

1. **Completion predicate name.** Brain predicates must match `^[a-z][a-z_]*$`, so `course.completed` is stored as
   `course_completed` (source/confirmer `system:completion`) and the audit payload carries `event: course.completed`.
   It is the second system-confirmed writer besides directory sync, justified because the completion service has
   already verified a signed, unreplayed token. **Dante/brain owner: confirm.**
2. **Sandbox assembly lives in `services/api/src/sandbox.ts`** and uses TotulSim as the sandbox tenant (FR-JS-1).
   TotulSim is a sandbox environment, not a test double, so `no-fakes-in-prod` does not cover it. The pilot assembly
   (vault keys, Actor in its own process, real Totul) is not built.
3. **The web still ships `FakeInbox` / `StubReader` in `src/main.tsx`** (S1-11, Heph). They are under
   `src/inbox/fakeInbox.ts`, which the new rule's path pattern does not match, so the rule passes. **Decision needed:**
   rename to `src/inbox/fakes.ts` (the rule then fails until S1-11 wires the real inbox), or leave it to S1-11.
4. **`propose_action` creates a decision, not an approval request.** The approval (and its sealed content) is still
   made by the mode's own fixed-control path (e.g. Email mode's Review send). A follow-up can let a `require_approval`
   proposal open the right mode pre-filled. Nothing a runtime emits can create an approval.
5. **`/api` prefix.** The api accepts both `/v1/...` and `/api/v1/...` (same-origin SPA through the Cloudflare route
   or the vite proxy). `GET /health` is unauthenticated. The vite proxy env var is now `TAMAM_API_PORT`.
6. **No new third-party dependencies.** The SSE reader in `services/tam-runtime/src/sse.ts` is about 30 lines, and
   the Letta adapter uses `fetch`, not `@letta-ai/*` (which the dependency rules forbid outside the gateway anyway).
7. **The s1-flows report's `installWorker()` note is superseded** by `installFlowWorker` (ops, DB owner).
