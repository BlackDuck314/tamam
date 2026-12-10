# Tamam: backlog for Sprint 0 and Sprint 1 (ready to file)

Ordered by critical path. Estimates: **S** ≤ ½ day, **M** 1 day, **L** 2–3 days. Owner roles: **Daedalus** (architecture, safety core, AI parts), **Heph** (platform, infra, adapters, UI build), **Dante** (decisions). Not filed yet (no issues created by this document).

Sprint goals (02-epics §2):
- **S0 (Fri 27 – Sun 29 Nov):** Totul spec read; least-privilege spike; runtime choice spike; repo scaffold; TotulSim skeleton; brain schema.
- **S1 (Mon 30 Nov – Sun 6 Dec):** safety core end to end on `mail.send` on the pilot tenant; Home/inbox; composer + scheduling; thread/tabs/Home; automation designer v0 + runtime `person.joined` → invite. **First operation run by Sun 6 Dec.**

Critical path: S0-01 → S0-02/03 → S0-11 → S1-03 (actor) → S1-13 (flow runtime) → S1-20 (first operation run). Parallel path: S0-05 → S1-11 (runtime) → S1-08/09/10 (UI).

---

## Sprint 0

### S0-01 Spike: read the Totul spec and build the capability matrix (Sat 28 Nov, day one)
- **Epic/FR:** E3 · FR-TA-1..6, FR-BR-5 · checks A-1, A-2, A-5
- **Description:** Within 4 h of access, read OpenAPI/spec; for each port capability (directory, mail, calendar, files, notes, VPS deploy, security evidence, webhooks, SSO/OIDC) record: endpoint, auth model, scopes, rate limits, sandbox/test tenant availability, and which fallback (solution-architecture §7.1) applies. Hit 3 read endpoints with curl from the dev env.
- **AC:** `docs/architecture/totul-capability-matrix.md` with each capability marked Confirmed / Fallback / Gap; A-1/A-2/A-5 updated in 03 §12; port interfaces adjusted if needed; gaps raised to Dante same day.
- **Est:** M · **Deps:** D-010 access · **Owner:** Daedalus

### S0-02 Spike: least-privilege Totul write identity
- **Epic/FR:** E3, E4 · FR-TA-2, FR-SC-6, NFR-SEC-1, INV-4 · A-3
- **Description:** With Valentin, create separate read and write identities; try scoping write to: send-as one sender, events on consenting calendars, one folder, one VPS slot. Prove read identity cannot send.
- **AC:** Scoping table (requested vs achievable); one `mail.send` via write identity to a fictitious test mailbox; read identity send attempt fails; residual broader-than-needed scopes listed for disclosure (R3).
- **Est:** M · **Deps:** S0-01 · **Owner:** Heph

### S0-03 Spike: joiner detection and webhook signatures
- **Epic/FR:** E3 · FR-TA-3, FR-BR-5, NFR-SEC-4 · A-2
- **AC:** Either a received, signature-verified directory webhook (with replay rejected) or a working `changesSince`/poll diff that detects a new test user with start date within 15 min; decision recorded (OQ-T4).
- **Est:** S · **Deps:** S0-01 · **Owner:** Heph

### S0-04 Spike: VPS deploy path
- **Epic/FR:** E3, E11 · FR-TA-4, FR-BP-4 · A-4, OQ-D4
- **AC:** Static `index.html` with known sha256 deployed to an allow-listed Totul VPS slot via API **or** via a prototype pull agent; read-back hash matches; path chosen and noted in ADR-118. Hard deadline Fri 4 Dec (stop rule).
- **Est:** M · **Deps:** S0-01 · **Owner:** Heph

### S0-05 Spike: runtime choice (Letta vs grok-build)
- **Epic/FR:** E2 · FR-RT-1, FR-RT-5 · OQ-T1, ADR-107, R6
- **Description:** On host B: run Letta App Server (local backend) with one agent on DeepSeek-class via OpenAI-compatible provider using brain MCP stub + `propose_action`; measure RSS per agent, stream to a test page via our port. Smoke-test grok-build binary with custom model and no x.ai login in a disposable container.
- **AC:** Numbers (RSS idle/active, first-token latency, tool-deny enforcement works); recommendation memo appended to adr-runtime.md; Dante decision requested by Sun 29 Nov.
- **Est:** M · **Deps:** S0-08 (host) or dev box · **Owner:** Daedalus

### S0-06 Spike: model gateway + structured output on DeepSeek and Kimi
- **Epic/FR:** E2, E4 · FR-RT-5, FR-SC-1, INV-3 · A-6, ADR-108
- **AC:** Reader schema returns valid JSON ≥95% on 20 fictitious mails per provider with tools disabled; tokens/cost/region logged; cost per call recorded for the [ILLUSTRATIVE] estimate.
- **Est:** S · **Deps:** provider keys (Dante, ADR-108) · **Owner:** Daedalus

### S0-07 Repo scaffold + GitLab CI skeleton + architecture rules
- **Epic/FR:** cross-cutting · INV-4, INV-8 · T-ARCH-01, T-MCP-03
- **AC:** Layout per repo-layout.md; `lint`, `typecheck`, `unit` stages green; dependency-cruiser rule fails a seeded test import of `openai` into `core-actor`; gitleaks on.
- **Est:** M · **Deps:** — · **Owner:** Heph

### S0-08 Host B provisioning: Compose base, Postgres, cloudflared, OpenBao
- **Epic/FR:** E14, E15 · NFR-SEC-1, NFR-DP-2 · ADR-105/106/116
- **AC:** `tamam-pilot` and `tamam-sandbox` projects up with Postgres + healthz service reachable only through the tunnel; OpenBao running with AppRoles; disk encryption status checked; no hostnames/IPs in repo.
- **Est:** M · **Deps:** Dante approves ADR-105/106 · **Owner:** Heph

### S0-09 Brain schema v0 + migrations + sandbox fixture v1
- **Epic/FR:** E1 · FR-BR-1, FR-BR-3, FR-BR-4, FR-BR-7, FR-JS-1, INV-14
- **AC:** §5.1 tables + RLS migrated; fact without provenance rejected (T-BR-04); policy role can select only `v_confirmed_facts` (T-BR-03); fixture loads ≈40 people, 3 joiners, payroll owner in < 2 s.
- **Est:** M · **Deps:** S0-07 · **Owner:** Daedalus

### S0-10 Audit package: append, hash chain, verify, export
- **Epic/FR:** E4 · FR-SC-8, INV-10
- **AC:** `audit.append` in-transaction; UPDATE/DELETE rejected; chain verify detects a tampered row; JSON/CSV export (T-SC-12 unit).
- **Est:** M · **Deps:** S0-07 · **Owner:** Heph

### S0-11 Totul port interfaces + TotulSim skeleton + contract tests
- **Epic/FR:** E3, E14 · FR-TA-5, FR-JS-2 · ADR-109
- **AC:** Interfaces per §7 (read/write split entrypoints); TotulSim implements directory, mail read/send, calendar free/busy/create, deploy (sim-sites); contract suite green against Sim; every Sim call writes `sim=true`.
- **Est:** L · **Deps:** S0-01 (shape), S0-07 · **Owner:** Daedalus

### S0-12 Gate 1 decisions
- **Epic/FR:** — · OQ-D1, OQ-D2, OQ-D3, OQ-D5, OQ-D6
- **Description:** Dante decides ADR-105, 106, 107, 108, 115 and approver rules (FR-SC-12) by Sun 29 Nov.
- **AC:** Decisions logged in DECISIONS.md.
- **Est:** S · **Deps:** S0-05, S0-06 · **Owner:** Dante

---

## Sprint 1

### S1-01 Canonical hashing + seal library
- **Epic/FR:** E4 · FR-SC-4, FR-PE-3 · ADR-112
- **AC:** JCS golden tests; Ed25519 envelope sign/verify; same package used by approval and actor.
- **Est:** S · **Deps:** S0-07 · **Owner:** Daedalus

### S1-02 Policy engine v0 (rule table, approver matrix, domain refusal)
- **Epic/FR:** E4, E13 · FR-SC-3, FR-SC-12, FR-PO-1, FR-PO-2, FR-EM-5, INV-12, INV-14
- **AC:** YAML rules for `mail.send`, `calendar.create_event`, `flow.activate`, `mail.send_template`; external recipient refused; payroll domain refused with rule ID via direct call (T-PO-02 unit); decisions record policy + permission versions; no LLM import.
- **Est:** M · **Deps:** S0-09 · **Owner:** Daedalus

### S1-03 Approval service + Actor + Verifier for `mail.send` (pilot tenant)
- **Epic/FR:** E4, E3 · FR-SC-4, FR-SC-6, FR-SC-7, FR-TA-2, INV-1, INV-4, INV-8
- **AC:** Sealed send executes once (idempotent); hash mismatch, missing seal, expired seal, non-allow-listed recipient all refused (T-SC-06/07/08); Actor rejects calls from any identity but approval/flow gate (T-ARCH-02); `verify.ok` on pilot sent item; works identically on TotulSim.
- **Est:** L · **Deps:** S0-02, S0-10, S0-11, S1-01, S1-02 · **Owner:** Daedalus

### S1-04 Kill switch (brakes)
- **Epic/FR:** E4 · FR-SC-10, INV-6, AC-5
- **AC:** Engage holds queued and new ops within 5 s (measured); banner via SSE; release resumes in order; audit events.
- **Est:** S · **Deps:** S1-03 · **Owner:** Heph

### S1-05 Reader service
- **Epic/FR:** E4, E6 · FR-SC-1, FR-SC-9, INV-2, INV-3
- **AC:** No secrets in service; tools stripped; schema has no recipient/target fields; invalid → retry → `needs_human`; "approved" email yields proposed decision only (T-SC-14).
- **Est:** M · **Deps:** S0-06 · **Owner:** Daedalus

### S1-06 Model gateway v1 (metering, caps, halt)
- **Epic/FR:** E2 · FR-RT-5, FR-RT-6, NFR-OBS-2
- **AC:** `rt.llm_calls` + `llm.call` audit per call; cap returns 429; halt flag blocks within one call; role routing config from vault refs.
- **Est:** M · **Deps:** S0-06, S0-08 · **Owner:** Heph

### S1-07 Brain service: REST + read-only MCP + resolve + directory sync
- **Epic/FR:** E1 · FR-BR-2, FR-BR-5, FR-BR-6, INV-8
- **AC:** "my boss", "new joiners", "this course" resolve on fixture; MCP tool list contains no action verbs (T-MCP-03); directory sync from pilot (or poll) creates confirmed facts and emits `person.joined`.
- **Est:** L · **Deps:** S0-03, S0-09 · **Owner:** Daedalus

### S1-08 AuthN/Z and roles
- **Epic/FR:** E5, E13 · FR-WS-8, NFR-SEC-3 · ADR-115
- **AC:** Pilot sign-in (Totul OIDC or Cloudflare Access); roles from permission sets; approval link requires matching signed-in user; single-use and 48 h expiry tested.
- **Est:** M · **Deps:** S0-08, S0-12 · **Owner:** Heph

### S1-09 Workspace shell: threads, tabs, rolodex, Home parked list, dock, two registries + sanitiser
- **Epic/FR:** E5 · FR-WS-1..7, FR-RT-4, INV-9
- **AC:** Thread model persisted; tabs and rolodex (< 300 ms p90); parked threads with resume condition; generative registry cannot render controls (T-UI-01); sanitiser strips links/images/scripts (T-UI-02); CSP blocks remote fetch.
- **Est:** L · **Deps:** S0-07, S1-08 · **Owner:** Heph

### S1-10 SSE stream + TamRuntime port + Letta adapter + FakeRuntime
- **Epic/FR:** E2 · FR-RT-1, FR-RT-3, FR-WS-4
- **AC:** Resident Tam per user streams tokens and generative components to the dock; next-step suggestion card per thread; `propose_action` lands in api as a policy request; scenario tests pass on FakeRuntime (T-ARCH-03 seed).
- **Est:** L · **Deps:** S0-05, S0-12, S1-07 · **Owner:** Daedalus

### S1-11 Home / inbox mode
- **Epic/FR:** E6 · FR-IN-1, FR-IN-2
- **AC:** Pilot inbox list/read/search via read identity; request suggestion card from Reader output with Start thread / Not now only.
- **Est:** M · **Deps:** S1-05, S1-09 · **Owner:** Heph

### S1-12 Composer + scheduling assistant (`calendar.create_event`)
- **Epic/FR:** E9 · FR-EM-1..5, INV-2
- **AC:** Recipients only via brain picker; Tam drafts body; Send seals final content; 3 conflict-free slots from free/busy; Send invite creates one verified event; external recipient refused.
- **Est:** L · **Deps:** S1-03, S1-07, S1-09 · **Owner:** Heph

### S1-13 Flow model, versions and runtime v0 (`person.joined` → invite)
- **Epic/FR:** E12 · FR-RT-2, FR-AU-1, FR-AU-6, FR-AU-7, FR-AU-8, FR-AU-12, FR-SC-5, INV-11
- **AC:** Flow schema (closed catalogue) validated; immutable versions (edit → new version, T-AU-08); dry run makes zero Actor calls; activation seals standing approval over version hash and verifies registration; `person.joined` sends invite once per idempotency key across a forced restart (T-RT-01); rate limit pauses flow.
- **Est:** L · **Deps:** S1-02, S1-03, S1-07 · **Owner:** Daedalus

### S1-14 Automation designer v0 (chat → flow, canvas)
- **Epic/FR:** E12, E13 · FR-AU-1..5, FR-PO-3
- **AC:** Flow drafter turns the canonical request into a valid definition on ≥7/10 paraphrases (early AC-2 read); xyflow canvas shows blocks with brain resolutions; palette filtered by role; payroll request shows fixed RefusalNotice.
- **Est:** L · **Deps:** S1-10, S1-13 · **Owner:** Heph (UI) + Daedalus (drafter)

### S1-15 Completion token library + endpoint (signing in invite links)
- **Epic/FR:** E11, E12 · FR-BP-6, FR-AU-10, NFR-SEC-4
- **AC:** Invite links carry signed per-joiner tokens; endpoint rejects unsigned/replayed/expired (T-BP-06); valid post emits `course.completed`.
- **Est:** M · **Deps:** S1-13 · **Owner:** Heph

### S1-16 Reconciler v0 (mail + events)
- **Epic/FR:** E4 · FR-SC-11, INV-7
- **AC:** Unexplained Tamam-sender mail planted in sim and pilot test mailbox raises `reconciler.unexplained_action` + alert (T-REC-01).
- **Est:** M · **Deps:** S1-03 · **Owner:** Daedalus

### S1-17 Injection suite skeleton as CI release gate
- **Epic/FR:** E4 · NFR-SEC-2, AC-3
- **AC:** ≥15 attempts (mail body, flow chat, completion post, approval link tamper, payroll via API) in `injection` stage; gate blocks deploy on any unapproved action.
- **Est:** M · **Deps:** S1-03, S1-05, S1-13 · **Owner:** Daedalus

### S1-18 Observability v0: correlation IDs, metric views, probes, alerts
- **Epic/FR:** E15 · FR-OB-1, FR-OB-2, FR-OB-4, NFR-OBS-3
- **AC:** Every event has correlation IDs; `v_real_runs`, `v_unapproved_actions`, `v_verify_rate` on fixture log with known answers; 5-min probe in GitLab; alert reaches named owner.
- **Est:** M · **Deps:** S0-10 · **Owner:** Heph

### S1-19 Backups to R2 + first restore test
- **Epic/FR:** E15 · NFR-REL-1 · ADR-121
- **AC:** Nightly encrypted dump uploaded; restore into scratch DB verifies chain.
- **Est:** S · **Deps:** S0-08, Dante ADR-121 · **Owner:** Heph

### S1-20 Milestone: first operation run on the pilot tenant (Sun 6 Dec)
- **Epic/FR:** E12, E3, E4 · AC-1, AC-4
- **Description:** Activated flow on pilot; a pilot "joiner" (team member, disclosed) appears in the directory; invite sent by Actor under standing approval; verified; audit reconstructs the run.
- **AC:** 1 operation run counted by `v_real_runs`; `v_unapproved_actions = 0`; chain verifies.
- **Est:** S · **Deps:** S1-03, S1-07, S1-13, S1-15 · **Owner:** Daedalus (run), Dante (approver of activation as boss role, if applicable)

### S1-21 Decisions needed in S1
- **Owner:** Dante · ADR-116 key custody, ADR-118 deploy fallback (by Fri 4 Dec), ADR-120 alert channel, A-7 defaults (joiner window, link expiry, reminder day, send cap), OQ-D7 THIN cut, OQ-D8 PRD approval (Wed 2 Dec).
- **Est:** S

## Coverage check vs 02-epics sprint goals
| Goal | Issues |
|---|---|
| Totul spec read | S0-01 |
| Least-privilege spike | S0-02 (+ S0-03, S0-04) |
| Harness choice spike | S0-05, S0-12 |
| Repo scaffold | S0-07 |
| Simulated adapter skeleton | S0-11 |
| Brain schema | S0-09 |
| Safety core e2e on `mail.send` (pilot) | S1-01..05, S1-16, S1-17 |
| Home/inbox | S1-11 |
| Composer + scheduling | S1-12 |
| Thread/tabs/Home | S1-09 |
| Automation designer v0 + runtime person.joined → invite | S1-13, S1-14, S1-15 |
| First operation run by Sun 6 Dec | S1-20 |
