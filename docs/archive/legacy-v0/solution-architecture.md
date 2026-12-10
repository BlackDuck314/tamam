---
title: "Tamam: Solution architecture"
version: "v1.0 DRAFT"
date: "27 Nov 2026 (Asia/Dubai)"
status: "DRAFT, not approved. Items marked [P] need Dante (see adr-index.md)."
owner: "Daedalus (Chief Engineer)"
inputs: "DECISIONS.md D-001..D-012; vision; 01-storyboard; 02-epics; 03-requirements (FR/INV/NFR/AC); PRD v0.9 §4–6, §10; Totul brochure; seed/ui-stack-proposal-v0; adr-runtime.md"
---

# Tamam: Solution architecture v1.0 DRAFT

> **Labels:** [D] Dante decided · [P] proposed, needs Dante · [A] assumption (check named) · [TEAM] engineering call · [ILLUSTRATIVE] example numbers · [SIM] simulated in the judge sandbox. **Every Totul API capability is [A] until the spec (expected Sat 28 Nov, D-010) is read and the S0 spikes confirm it.**
>
> **Hygiene:** fictitious people and domains only (`example.test`). No hostnames or IPs. The two candidate servers are **estate host A (8c/15G)** and **estate host B (4c/7G)**.
>
> **Originality (ADR-122, carries v0.9 ADR-012):** fresh build. Runtime components (Letta / grok-build, Postgres, open-source UI libraries) are dependencies. The brain, safety core, workspace, flow runtime and Totul adapter are new code in the Tamam repo.

## 0. Architecture in one paragraph

A browser workspace (static SPA on Cloudflare Pages) talks over HTTPS/SSE, through a Cloudflare Tunnel, to **one estate host** running a Docker Compose stack. Inside the stack, LLM-bearing components (Tam runtime, Reader, Research worker, Composer/Builder/Flow drafter) can only **read** the brain and **request** actions. A deterministic **safety core** (policy → approval seal → Actor → Verifier → audit, plus reconciler and kill switch) is the only path to an external effect, and the **Actor** is the only holder of Totul write credentials. A durable **flow runtime** (Postgres-backed timers) runs activated automations under a standing approval bound to the exact flow version hash. A **Totul adapter port** has two implementations: the real tenant adapter (pilot) and **TotulSim** (judge sandbox, `[SIM]`), behind one interface and one contract test suite.

## 1. Context diagram (C4 level 1)

```mermaid
flowchart LR
  noor["Loop owner (Noor)\nbrowser"]
  karim["Boss (Karim)\nemail + approval page"]
  yusuf["New joiner (Yusuf)\nemail + course site"]
  lina["IT admin (Lina)\ncockpit, kill switch"]
  ana["Auditor (Ana)\naudit view, read-only"]
  judge["Judge\nprivate browser window"]

  subgraph tamam["Tamam (this system)"]
    ws["Workspace SPA\n(Cloudflare Pages)"]
    be["Tamam backend\n(estate host, Compose,\nvia Cloudflare Tunnel)"]
  end

  totul["Totul Digital tenant\nCloud Office (mail, calendar, contacts,\nfiles, notes), directory, VPS, SOC/SIEM\n[A: REST + OpenAPI + webhooks]"]
  llm["Model providers\nOpenAI-compatible APIs\n(DeepSeek / Kimi class; optional self-hosted vLLM)"]
  web["Public web\n(research fetches only)"]
  cf["Cloudflare\nPages, Tunnel, Access, R2 (backup)"]
  gl["GitLab\n(repo, CI, audit anchors)"]

  noor --> ws
  lina --> ws
  ana --> ws
  judge --> ws
  karim -->|"signed approval link + sign-in"| ws
  ws -->|"HTTPS / SSE"| be
  be -->|"read identity / Actor write identity"| totul
  totul -->|"signed webhooks [A] / poll"| be
  totul -->|"mail, invites"| karim
  totul -->|"mail, invites"| yusuf
  yusuf -->|"course site on Totul VPS\nsigned completion post"| be
  be -->|"chat completions, no credentials in prompts"| llm
  be -->|"Research worker egress only"| web
  cf --- ws
  cf --- be
  be -->|"nightly encrypted backup,\ndaily audit anchor"| cf
  be -->|"audit anchor"| gl
```

## 2. Container diagram (C4 level 2)

```mermaid
flowchart TB
  subgraph edge["Cloudflare (free tier)"]
    pages["web: Workspace SPA\nVite + React, assistant-ui, OpenUI (read-only registry),\nshadcn/Radix, Motion, Rive, xyflow"]
    edgew["edge Worker\nCSP headers, sandbox gate,\ncompletion-post rate limit"]
    tunnel["Cloudflare Tunnel (cloudflared)"]
  end

  subgraph host["Estate host (Docker Compose project: tamam-pilot | tamam-sandbox)"]
    direction TB
    subgraph llmzone["LLM zone (net: llm-net). Untrusted content OR private-data reads. NEVER act."]
      tamrt["tam-runtime\nTamRuntime port →\nLetta App Server (resident Tams)\n+ grok-build build worker [P ADR-107]"]
      reader["reader\nno tools, no creds, schema JSON only"]
      research["research-worker\nweb egress only, no private data"]
      gw["model-gateway\nprovider-neutral, structured output,\nmetering, caps, kill switch"]
    end
    subgraph appzone["App zone (net: app-net)"]
      api["api\nBFF: auth, threads/views, SSE,\nflow designer, fixed controls"]
      brain["brain\nREST + MCP (read + propose_fact)"]
      ingest["ingest\nTotul read adapter: inbox, directory sync,\nwebhook receiver"]
      flow["flow-runtime\ngraphile-worker: timers, schedules,\ntriggers, policy gate"]
      builder["site-builder\nfixed templates, sanitiser,\nlink/asset check, artefact hash"]
      completion["completion\nsigned-token verify, replay cache"]
    end
    subgraph corezone["Safety core (net: core-net). Deterministic. No LLM client (CI-enforced)."]
      policy["policy\nversioned YAML rule table"]
      approval["approval\ncanonical hash, seal, links"]
      actor["actor\nONLY holder of Totul write creds\nallow-listed ops/targets"]
      verifier["verifier\nread-back"]
      reconciler["reconciler"]
      brakes["brakes (kill switch)"]
      audit["audit\ninsert-only hash chain"]
    end
    pg[("Postgres 16\nschemas: brain, ws, flow, ops, audit, rt")]
    vault["OpenBao (vault)\nper-service AppRole"]
    blob[("blob volume\nbodies, decks, artefacts\n(content-addressed)")]
  end

  totul["Totul tenant (pilot) | TotulSim [SIM] (sandbox)"]
  llm["Model providers"]

  pages --> edgew --> tunnel --> api
  tunnel --> completion
  api <--> tamrt
  tamrt -->|"MCP read, propose_fact,\npropose_action"| brain
  tamrt -->|"propose_action (typed request)"| api
  tamrt --> gw
  reader --> gw
  research --> gw
  gw --> llm
  api --> reader
  api --> research
  api --> builder
  api --> policy
  api --> approval
  flow --> policy
  flow -->|"run under standing approval"| actor
  approval -->|"sealed op"| actor
  actor --> totul
  verifier --> totul
  reconciler --> totul
  ingest --> totul
  ingest --> reader
  completion --> flow
  brakes --> actor
  policy --> brain
  api --> pg
  brain --> pg
  flow --> pg
  approval --> pg
  actor --> pg
  audit --> pg
  actor --> vault
  ingest --> vault
  verifier --> vault
```

Arrows into `actor` exist **only** from `approval` and `flow-runtime`'s policy gate (INV-8), enforced by mTLS service identity on `core-net` plus a signed op envelope the Actor verifies (§6.6).

## 3. Component responsibilities and traceability

| Component | Responsibility | Requirements satisfied |
|---|---|---|
| **web** (SPA) | Workspace shell, threads, tabs, rolodex, Tam dock with Rive avatars, 7 modes, two UI registries (generative read-only vs fixed controls), sanitised rendering, strict CSP, role-gated modes. Cockpit, audit view, judge side panels and clock controls. | FR-WS-1..8, FR-IN-1/2 (UI), FR-RD/PE/DS (UI), FR-EM-1..3 (UI), FR-BP-2, FR-AU-2/3/5, FR-PO-3, FR-JS-2/4/6, FR-OB-3, INV-9 |
| **edge Worker** | Security headers/CSP for SPA and preview origin, judge sandbox gate, rate limit on completion posts. Holds no secrets beyond a Turnstile key. | FR-BP-2, NFR-SEC-4/5, FR-JS-6 caps |
| **api** (BFF) | AuthN/Z, sessions, thread/view/object CRUD, SSE fan-out, fixed control endpoints (Send, Send invite, Publish, Activate, Approve/Deny, Kill switch, sandbox clock). Re-validates every mutation server-side. Turns `propose_action` into policy requests. Never calls the Actor. | FR-WS-1/5/6/8, FR-IN-1, FR-EM-1/2/4/5, FR-BP-4, FR-AU-5/7, FR-PO-2 (API path), INV-2, INV-8, INV-9 |
| **tam-runtime** | `TamRuntime` port (send/stream/interrupt/spawn/suspend). Adapter 1: Letta App Server, one resident agent per user; adapter 2 (build jobs): grok-build ACP in a throwaway container [P ADR-107]. Tools available to Tams: brain MCP (read, `propose_fact`), `propose_action`, `request_build`, `render_component` (generative registry only). | FR-RT-1/3/4, FR-RD-1, FR-PE-1/2, FR-DS-1, FR-AU-1/4, INV-8 |
| **reader** | Only path for untrusted text (mail bodies, files, completion free-text, flow chat, research excerpts into private context) → schema JSON with `injection_flags[]`. Pure gateway call, tools disabled; retry once then "needs human". Schema has **no recipient/target fields**. | FR-SC-1, FR-SC-9, FR-IN-2, FR-RD-5, INV-2, INV-3 |
| **research-worker** | Web fetch + summarise into source cards with quoted excerpts and flags. Network: egress to public web via proxy; no route to brain, pg, Totul. Receives only the prompt text. | FR-SC-2, FR-RD-2/4, INV-5 |
| **model-gateway** | Provider-neutral OpenAI-compatible client; JSON-schema structured output; per-call `llm.call` event (model, provider, region, tokens, cost); per-tenant/session/day caps; model kill switch. | FR-RT-5, FR-RT-6, NFR-OBS-2, NFR-SOV-2, FR-JS-6 |
| **brain** | Org model (people, roles, groups, manager, joiners, courses, enrolments, completions, permissions, resources, decisions) with provenance; resolution (`pg_trgm` + alias tables, deterministic); `proposed` vs `confirmed` facts; versioned permission sets; REST + read-only MCP (+ `propose_fact`). | FR-BR-1..7, FR-PO-1, FR-DS-3, INV-14, INV-12 (source) |
| **ingest** | Totul **read** identity: inbox list/read/search, free/busy, directory sync every ≤15 min or on webhook; webhook signature/timestamp/replay checks; emits `person.joined`. Bodies go to Reader before any LLM sees them. | FR-TA-1, FR-TA-3, FR-BR-5, FR-IN-1, NFR-SEC-4 |
| **flow-runtime** | Flow definitions/versions, validation against closed catalogue, dry run (no Actor), durable timers and schedules (graphile-worker), trigger matching, `not_completed` condition, rate limits, policy gate per step, Actor call citing standing approval. | FR-RT-2, FR-AU-1, FR-AU-5..12, FR-SC-5, INV-11, INV-12, NFR-REL-1 |
| **site-builder** | Deterministic static-site build from design spec into fixed reviewed template; sanitiser; link/asset allow-list; content-addressed artefact (`sha256`); per-joiner token placeholder. No LLM client (text was generated upstream and passes as data). | FR-BP-1, FR-BP-3, FR-DS-2, INV-13, NFR-SEC-5 |
| **completion** | Public endpoint for course-site completion posts; verifies HMAC token, expiry, single use (replay cache); emits `course.completed`. | FR-BP-6, FR-AU-10, NFR-SEC-4 |
| **policy** | Deterministic rule table (YAML, versioned, hashed): action type × actor role × recipient class × target × content class × flow version × permission version → `allow_with_owner_approval` / `needs_approvals(set)` / `refuse(rule_id)`. Reads **confirmed** brain facts only. Domain allow-list (payroll/finance/HR-record/access-rights refused). | FR-SC-3, FR-SC-12, FR-EM-5, FR-PO-1/2, FR-BR-7, INV-12, INV-14 |
| **approval** | Canonical content hash (RFC 8785 JCS → SHA-256), seal creation, in-app approve via fixed control, signed single-use expiring links bound to sign-in, standing approvals on flow version hash, proposed decisions from email replies (owner confirms). | FR-SC-4, FR-SC-5, FR-SC-9, FR-EM-2, FR-PE-3, FR-AU-7, NFR-SEC-3, INV-1 |
| **actor** | No LLM. Verifies op envelope signature, seal, content hash, kill switch, allow-list, rate limit, idempotency key; executes `mail.send`, `calendar.create_event`, `files.put`, `vps.deploy`, `flow.register` via Totul **write** identity. | FR-SC-6, FR-TA-2, FR-TA-4, FR-AU-8, INV-1, INV-4, INV-8 |
| **verifier** | Read-back of each op (sent item, event, file, deployed hash by URL fetch, registration); `verify.ok/failed`; one retry then alert; writes `system:verifier` brain facts (e.g. published version). | FR-SC-7, FR-BP-4/5, FR-EM-4, FR-AU-7, AC-1 |
| **reconciler** | Every 10 min [P]: Totul sent items (Tamam sender), events, deployed hashes, registered flows vs approvals/ops; `reconciler.unexplained_action` + alert. | FR-SC-11, INV-7, AC-4 |
| **brakes** | Kill switch state row + `NOTIFY`; Actor checks before every op and subscribes; held ops queue; release by IT admin; state broadcast to all SSE clients. | FR-SC-10, INV-6, AC-5 |
| **audit** | Insert-only, hash-chained events; bodies out of chain; export JSON/CSV; chain verification job; daily anchor export. | FR-SC-8, FR-OB-1, INV-10, AC-7 |
| **metrics** (SQL views in `audit`/`ops`) | Versioned metric views computed from the audit log; sandbox excluded. | FR-OB-2, AC-1 |
| **ops-probe** | Uptime probe every 5 min (external: GitLab scheduled pipeline), daily synthetic sandbox run J3+J5, alerts. | FR-OB-4, NFR-REL-3, AC-8 |
| **TotulSim** | Simulated tenant behind the same port; per-session fixture data; every call labelled `[SIM]`; controllable clock and side-panel actors. | FR-TA-5, FR-JS-1..5 |

### 3.1 INV → component traceability

| INV | Enforced by (primary → backstop) |
|---|---|
| INV-1 no effect without matching seal | actor precondition → DB FK `actor_ops.approval_id NOT NULL` + hash check constraint → reconciler |
| INV-2 recipients/targets only from structured fields | reader schema (no such fields) → api composer accepts brain IDs only → policy ignores free text |
| INV-3 Reader no tools/creds | reader container (no secrets, `llm-net` only) → gateway `tools: none` enforced → T-ARCH-01 |
| INV-4 no LLM in core; allow-listed ops | CI dependency rule on `services/core-*` → `actor_allowlist` table → Totul write scoping [A] |
| INV-5 no trifecta | network zones + identities (§4) → T-ARCH-04 network test |
| INV-6 kill switch ≤5 s | brakes NOTIFY + actor pre-op check → SSE state banner |
| INV-7 unapproved = 0 | reconciler → metrics view `v_unapproved_actions` |
| INV-8 only approval + flow gate call Actor | mTLS identity allow-list on actor → signed op envelope → MCP has no action tool (T-MCP-03) |
| INV-9 generative UI cannot act | two registries in web → sanitiser → CSP → server re-validation in api |
| INV-10 audit insert-only, chain | DB grants + trigger → verify job + anchors |
| INV-11 flows run only under exact-version standing approval | flow-runtime gate → immutable `flow_versions` → actor seal check |
| INV-12 permissions deterministic | policy at save/activate/run → palette from permissions |
| INV-13 artefact purity, deployed = approved | site-builder → verifier hash fetch |
| INV-14 proposed facts ignored by policy | brain view `brain.v_confirmed_facts` is the only grant policy has |

### 3.2 FR → component (expanded, every ID)

| FR | Component(s) |
|---|---|
| FR-BR-1, -2, -3, -6, -7 | brain |
| FR-BR-4 | brain (proposed status) + policy (`v_confirmed_facts`) + api (confirm) |
| FR-BR-5 | ingest → brain |
| FR-RT-1, FR-RT-3, FR-RT-4 | tam-runtime (+ api thread state for FR-RT-4) |
| FR-RT-2 | flow-runtime |
| FR-RT-5, FR-RT-6 | model-gateway |
| FR-TA-1, FR-TA-3 | ingest (Totul read port) |
| FR-TA-2, FR-TA-4 | actor (Totul write port) |
| FR-TA-5 | TotulSim | 
| FR-TA-6 | actor → SecurityEvidence port (C) |
| FR-SC-1, FR-SC-9 | reader (+ approval proposed decisions) |
| FR-SC-2 | research-worker |
| FR-SC-3, FR-SC-12 | policy |
| FR-SC-4, FR-SC-5 | approval |
| FR-SC-6 / -7 / -8 / -10 / -11 | actor / verifier / audit / brakes / reconciler |
| FR-WS-1, FR-WS-5 | api (ws schema) + web |
| FR-WS-2, FR-WS-3, FR-WS-4 | web (+ tam-runtime status for avatar states) |
| FR-WS-6, FR-WS-7 | web registries + sanitiser, api re-validation, edge CSP |
| FR-WS-8 | web + api + policy (permission sets) |
| FR-IN-1 / FR-IN-2 | ingest + web / reader + web |
| FR-RD-1..5 | web + research-worker + reader (FR-RD-5) + api objects (FR-RD-3 buckets/pins) |
| FR-PE-1, FR-PE-2 | composer worker (gateway) + web; FR-PE-3 api PDF renderer + approval hash |
| FR-EM-1, -2, -4, -5 | api + brain + approval + actor + verifier + policy |
| FR-EM-3 | api scheduling (calendar free/busy via ingest read port; deterministic slot finder) |
| FR-DS-1, FR-DS-2, FR-DS-3 | composer worker + site-builder constraints + policy/permissions |
| FR-BP-1, FR-BP-3 | site-builder |
| FR-BP-2 | web preview iframe + edge CSP |
| FR-BP-4, FR-BP-5 | api → policy → approval → actor `vps.deploy` → verifier (brain fact, rollback) |
| FR-BP-6 | completion |
| FR-AU-1, FR-AU-4 | flow-drafter worker + flow-runtime validation |
| FR-AU-2, FR-AU-3, FR-AU-5 | web (xyflow canvas, palette from permissions) + flow-runtime versioning |
| FR-AU-6..12 | flow-runtime (+ approval/actor/verifier for FR-AU-7) |
| FR-PO-1, FR-PO-2 | brain permission sets + policy (save, activate, run, API) |
| FR-PO-3 | web RefusalNotice (fixed control registry) |
| FR-JS-1..6 | TotulSim, sandbox Compose project, api session tenants, web clock/side panels, gateway caps |
| FR-OB-1..4 | audit, metric views, web cockpit, ops-probe |

All **Must** FRs are mapped in §3 (each row's last column) and above. FR-TA-6 (C) is mapped to the SOC evidence port (§7); FR-RT-6 (S) to the gateway.

## 4. Lethal-trifecta table (INV-5)

Private data = tenant mail/files/brain/thread data. Untrusted content = mail bodies, web pages, uploaded files, completion payloads, flow chat. Ability to act = any external effect on Totul or the public web beyond fetch.

| Component | Private data | Untrusted content | Ability to act | Credentials | Network | Verdict |
|---|---|---|---|---|---|---|
| reader | ✗ (only the text it is given; no store access) | ✓ | ✗ | none | llm-net → gateway only | 1 of 3 |
| research-worker | ✗ | ✓ (web) | ✗ (GET via egress proxy, no POST, no private data to leak) | none | web egress proxy, gateway | 1 of 3 (+ fetch; exfil via URL query blocked: proxy strips query on non-allow-listed hosts [TEAM]) |
| tam-runtime (resident Tam) | ✓ (brain read, thread data) | ⚠ only **Reader-processed** structured output and quoted source cards marked as data | ✗ (only `propose_action`) | brain read token, gateway token | llm-net, brain, api | 2 of 3, cannot act |
| build worker (grok-build) | ✗ (design spec only) | ⚠ generated text | ✗ (writes to scratch volume; no network except gateway) | gateway token | gateway only | 1 of 3 |
| model-gateway | transit only | transit | ✗ | provider keys | provider egress | pass-through, no tools |
| api | ✓ | ✓ (stores bodies) | ✗ (requests policy/approval only) | session keys | app-net, core-net (policy, approval) | 2 of 3, cannot act |
| ingest | ✓ | ✓ (fetches mail) | ✗ (read identity) | Totul **read** identity | Totul, app-net | 2 of 3, read-only creds |
| policy / approval | ✓ (structured) | ✗ (hashes and structured fields only) | ✗ directly (approval forwards seals) | signing key (approval) | core-net | 1–2 of 3 |
| actor | ✓ (sealed payload) | ✗ (executes sealed bytes; never interprets) | ✓ | Totul **write** identity, op-envelope verify key | core-net, Totul | 2 of 3, no LLM, no interpretation |
| verifier / reconciler | ✓ | ✗ (compares hashes) | ✗ | Totul read identity (separate instance) | core-net, Totul | 1 of 3 |
| flow-runtime | ✓ | ⚠ completion events (verified token, free text → Reader) | ✗ directly (calls Actor with standing approval) | op-envelope signing key (flow gate) | app-net, core-net | 2 of 3 via deterministic gate |
| site-builder | ✗ | ⚠ generated text as data | ✗ | none | none (no egress) | 1 of 3 |

## 5. Data model (Postgres 16)

One database per environment (`tamam_pilot`, `tamam_sandbox`). Every table carries `tenant_id`; **row-level security** on `tenant_id` (`app.tenant_id` set per transaction) gives judge-session isolation without schema churn [TEAM ADR-102]. IDs are prefixed ULIDs (`thr_`, `vw_`, `obj_`, `apv_`, `op_`, `flw_`, `fv_`, `run_`, `fct_`). Each service connects with its own DB role; grants are listed per schema. Bodies and binaries live in the content-addressed blob store (`sha256` key); tables hold the hash.

### 5.1 `brain` schema

```sql
CREATE TABLE brain.entities (
  id text PRIMARY KEY, tenant_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('person','role','group','course','course_version',
        'enrolment','completion','resource','decision','permission_set')),
  display_name text, aliases text[] DEFAULT '{}',
  attrs jsonb NOT NULL DEFAULT '{}', created_at timestamptz DEFAULT now());
CREATE INDEX ON brain.entities USING gin (display_name gin_trgm_ops);

-- every assertion about an entity is a fact with provenance (FR-BR-3)
CREATE TABLE brain.facts (
  id text PRIMARY KEY, tenant_id text NOT NULL,
  subject_id text NOT NULL REFERENCES brain.entities(id),
  predicate text NOT NULL,              -- 'manager_of','member_of','start_date','prefers','published_version',...
  object_id text NULL, object_value jsonb NULL,
  source text NOT NULL,                 -- 'totul:directory', 'thread:thr_..', 'model:tam_noor', 'human:usr_..'
  observed_at timestamptz NOT NULL,
  confidence numeric(3,2) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  status text NOT NULL CHECK (status IN ('proposed','confirmed','rejected','superseded')),
  confirmed_by text NULL,               -- usr_.. | 'system:verifier' | 'system:directory-sync'
  confirmed_at timestamptz NULL,
  supersedes text NULL REFERENCES brain.facts(id),
  CHECK (status <> 'confirmed' OR confirmed_by IS NOT NULL),
  CHECK (NOT (source LIKE 'model:%' AND status='confirmed' AND confirmed_by LIKE 'system:%')));
-- policy role is granted ONLY this view (INV-14)
CREATE VIEW brain.v_confirmed_facts AS SELECT * FROM brain.facts WHERE status='confirmed';

CREATE TABLE brain.permission_sets (            -- FR-BR-7, FR-PO-1
  id text, version int, tenant_id text NOT NULL, role_id text NOT NULL,
  domains text[] NOT NULL,                      -- e.g. {'training'}; never 'payroll' unless role owns it
  action_types text[] NOT NULL, recipient_classes text[] NOT NULL, publish_targets text[] NOT NULL,
  modes text[] NOT NULL, sha256 bytea NOT NULL, created_by text NOT NULL, created_at timestamptz,
  PRIMARY KEY (id, version));
CREATE TABLE brain.aliases (tenant_id text, phrase text, entity_kind text, resolver text, PRIMARY KEY(tenant_id, phrase));
  -- 'my boss' → resolver 'manager_of(current_user)'; 'new joiners' → 'joiners(window=30d)'
```
Writes: `ingest` (directory-sync, confirmed as `system:directory-sync`), `verifier` (confirmed as `system:verifier`), `api` (human confirm/reject), `brain` MCP `propose_fact` (status forced to `proposed`). Every write emits an audit event in the same transaction.

### 5.2 `ws` schema (threads, views, objects)

```sql
CREATE TABLE ws.threads (id text PRIMARY KEY, tenant_id text, owner_id text, title text,
  origin_kind text, origin_ref text,            -- 'mail', mail message id (FR-WS-1)
  state text CHECK (state IN ('active','parked','done','cancelled')),
  resume_on jsonb,                              -- [{"kind":"reply_received","ref":"msg_.."},{"kind":"approval_sealed","ref":"apv_.."}]
  context_summary text, next_step jsonb, created_at timestamptz, updated_at timestamptz);
CREATE TABLE ws.views (id text PRIMARY KEY, tenant_id text, thread_id text REFERENCES ws.threads,
  mode text CHECK (mode IN ('home','inbox','research','deck','compose','design','build','automate','audit','cockpit')),
  state jsonb, last_used_at timestamptz, position int);
CREATE TABLE ws.objects (id text PRIMARY KEY, tenant_id text, thread_id text, kind text
  CHECK (kind IN ('source_card','bucket','deck','deck_pdf','email_draft','event_draft','design_spec','artefact','flow_ref','note')),
  version int, content_sha256 bytea, blob_ref text, meta jsonb, created_by text, created_at timestamptz);
CREATE TABLE ws.bodies (sha256 bytea PRIMARY KEY, tenant_id text, blob_ref text, redact_after timestamptz); -- NFR-DP-1
```

### 5.3 `ops` schema (policy decisions, approvals, actor ops, brakes)

```sql
CREATE TABLE ops.policy_versions (id text PRIMARY KEY, sha256 bytea UNIQUE, yaml text, activated_by text, activated_at timestamptz);
CREATE TABLE ops.decisions (id text PRIMARY KEY, tenant_id text, correlation_id text, action_type text,
  request jsonb, outcome text CHECK (outcome IN ('allow_with_owner_approval','needs_approvals','refuse')),
  rule_id text, required_approvers text[], policy_version text REFERENCES ops.policy_versions,
  permission_set text, permission_version int, flow_version_id text NULL, created_at timestamptz);
CREATE TABLE ops.approvals (id text PRIMARY KEY, tenant_id text, decision_id text REFERENCES ops.decisions,
  kind text CHECK (kind IN ('one_shot','standing')),
  content_sha256 bytea NOT NULL,           -- JCS(canonical payload) → SHA-256 (FR-SC-4)
  canonical_ref text NOT NULL,             -- blob of the exact canonical bytes shown to approvers
  flow_version_id text NULL,               -- standing approvals (FR-SC-5)
  state text CHECK (state IN ('pending','sealed','denied','expired','revoked')),
  sealed_at timestamptz, expires_at timestamptz);
CREATE TABLE ops.approval_signoffs (approval_id text REFERENCES ops.approvals, approver_id text,
  channel text CHECK (channel IN ('in_app_control','signed_link')), link_jti text UNIQUE NULL,
  decided text CHECK (decided IN ('approve','deny')), decided_at timestamptz, session_id text,
  PRIMARY KEY (approval_id, approver_id));
CREATE TABLE ops.proposed_decisions (id text PRIMARY KEY, tenant_id text, thread_id text,   -- FR-SC-9
  source_msg_sha256 bytea, extracted jsonb, confirmed_by text NULL, label text);
CREATE TABLE ops.actor_allowlist (tenant_id text, op text, target_kind text, target text, PRIMARY KEY(tenant_id, op, target_kind, target));
CREATE TABLE ops.actor_ops (id text PRIMARY KEY, tenant_id text, op text NOT NULL,
  approval_id text NOT NULL REFERENCES ops.approvals,   -- INV-1 structural
  run_id text NULL, idempotency_key text NOT NULL, payload_sha256 bytea NOT NULL,
  state text CHECK (state IN ('queued','held','executing','done','failed','cancelled','refused')),
  refusal text NULL, external_ref text NULL, sim boolean NOT NULL DEFAULT false,
  created_at timestamptz, done_at timestamptz, UNIQUE (tenant_id, idempotency_key));
CREATE TABLE ops.verifications (op_id text REFERENCES ops.actor_ops, attempt int, outcome text CHECK (outcome IN ('ok','failed')), observed jsonb, at timestamptz, PRIMARY KEY (op_id, attempt));
CREATE TABLE ops.brakes (tenant_id text PRIMARY KEY, engaged boolean, engaged_by text, engaged_at timestamptz, reason text);
CREATE TABLE ops.reconciler_findings (id text PRIMARY KEY, tenant_id text, kind text, external_ref text, detail jsonb, found_at timestamptz, resolved_at timestamptz);
```
Constraint trigger on `actor_ops` insert: `payload_sha256` must equal the approval's `content_sha256` (one-shot) or match the flow-version template binding (standing: the approval's `flow_version_id` must equal the run's version and be `sealed`).

### 5.4 `flow` schema (flows, versions, runs, timers)

```sql
CREATE TABLE flow.flows (id text PRIMARY KEY, tenant_id text, owner_id text, name text, domain text, created_at timestamptz);
CREATE TABLE flow.flow_versions (id text PRIMARY KEY, flow_id text REFERENCES flow.flows, version int,
  definition jsonb NOT NULL,           -- closed catalogue only (FR-AU-1); JSON Schema validated
  templates jsonb NOT NULL,            -- invite, reminder, notify, report (FR-AU-4)
  recipient_class text, schedule jsonb, rate_limit jsonb,
  sha256 bytea NOT NULL,               -- JCS(definition+templates+recipient_class+schedule)
  state text CHECK (state IN ('draft','pending_activation','active','paused','retired')),
  standing_approval_id text NULL REFERENCES ops.approvals, created_at timestamptz,
  UNIQUE (flow_id, version));
-- immutability (INV-11): UPDATE allowed only on state/standing_approval_id; trigger rejects other changes
CREATE TABLE flow.runs (id text PRIMARY KEY, tenant_id text, flow_version_id text REFERENCES flow.flow_versions,
  trigger text, subject_id text, -- person
  state text CHECK (state IN ('running','waiting','done','failed','held','cancelled')),
  kind text CHECK (kind IN ('operation','dry_run','sandbox')), started_at timestamptz, ended_at timestamptz);
CREATE TABLE flow.run_steps (run_id text REFERENCES flow.runs, step_key text, state text,
  idempotency_key text UNIQUE,         -- (flow, version, person, step) (FR-AU-8)
  actor_op_id text NULL, due_at timestamptz, fired_at timestamptz, delay_ms int, PRIMARY KEY (run_id, step_key));
CREATE TABLE flow.completion_tokens (jti text PRIMARY KEY, tenant_id text, run_id text, person_id text,
  course_version_id text, expires_at timestamptz, used_at timestamptz NULL);  -- replay cache (FR-BP-6)
-- graphile_worker schema holds the durable jobs; job_key = idempotency_key
```

### 5.5 `audit` schema

```sql
CREATE TABLE audit.events (tenant_id text, seq bigint, ts timestamptz NOT NULL,
  correlation jsonb NOT NULL,          -- {thr, run, apv, op, llm}
  component text, event_type text, actor_identity text, payload jsonb, body_sha256 bytea NULL,
  sim boolean NOT NULL DEFAULT false, env text NOT NULL,   -- 'pilot' | 'sandbox' | 'test'
  prev_hash bytea NOT NULL, hash bytea NOT NULL, PRIMARY KEY (tenant_id, seq));
-- hash = SHA-256(prev_hash || JCS(row without hash)); seq allocated under per-tenant advisory lock
REVOKE UPDATE, DELETE, TRUNCATE ON audit.events FROM PUBLIC;   -- + BEFORE UPDATE/DELETE trigger raising
CREATE TABLE audit.anchors (tenant_id text, day date, last_seq bigint, last_hash bytea, exported_to text[], PRIMARY KEY (tenant_id, day));
```
Writers append through one SQL function `audit.append(...)` (SECURITY DEFINER), called inside the same transaction as the state change. Sandbox session reset deletes the **session tenant's** rows through a privileged reset role that is absent from the pilot database (the only deletion path, documented as such).

### 5.6 `rt` schema (runtime bookkeeping)
`rt.tams(user_id, runtime, runtime_agent_ref, persona_version)`, `rt.llm_calls(id, tenant_id, correlation, role, model, provider, region, tokens_in, tokens_out, cost_usd_est, latency_ms, schema_ok, at)`, `rt.caps(tenant_id, scope, limit_usd, window)`.

## 6. Safety core design (carried from PRD v0.9 §4–6, re-targeted)

### 6.1 Request path for a one-shot action (`mail.send`)
1. Owner presses fixed **Send** in composer (web) → `POST /v1/actions` with structured draft (recipient **brain IDs**, subject, body, attachment object IDs).
2. api resolves recipients via brain (confirmed facts only), builds canonical payload `{op, from, to[], cc[], subject, body_sha256, attachments[{name, sha256}]}` → **policy** → decision.
3. **approval**: `content_sha256 = SHA-256(JCS(payload))`; for owner-only rules the Send press **is** the sign-off (fixed control, session-bound); otherwise pending + approver notifications (system mail via Actor op `mail.send_system`, itself allow-listed to the Tamam system sender and pre-approved by a deployment-level standing approval [TEAM]).
4. Sealed → approval signs an **op envelope** `{op_id, approval_id, payload_sha256, idempotency_key, exp}` with Ed25519 key held in vault (path `core/approval/envelope`) → Actor queue (graphile-worker job, `core` queue).
5. **actor**: verify envelope signature + caller identity, brakes clear, allow-list, rate limit, recompute hash from blob bytes = sealed hash, idempotency key unused → execute via Totul write port → `actor.op.done`.
6. **verifier**: read sent item by `external_ref`, compare recipients and body hash → `verify.ok` → thread shows "Tamam — sent".
7. **reconciler** later confirms every Tamam-sender item maps to an `actor_ops` row.

### 6.2 Email replies
Reader extracts `{intent: approve|reject|question, confidence, injection_flags}` → `ops.proposed_decisions`; owner taps **Confirm** (fixed control) → label "confirmed by Noor from Karim's email" (FR-SC-9). Never a seal by itself.

### 6.3 Approval links (NFR-SEC-3)
`https://<app>/a/<jwt>` where JWT is EdDSA, `jti` single-use, `exp` 48 h [P], `sub` = approver ID; page requires sign-in and `session.user == sub`; shows canonical content rendered from `canonical_ref` (not from model output) and the hash prefix.

### 6.4 Kill switch (INV-6)
`POST /v1/brakes` (IT admin fixed control) → `ops.brakes.engaged=true` + `NOTIFY brakes` → actor workers stop dequeuing and mark queued ops `held` (measured budget: NOTIFY < 100 ms; SSE banner < 1 s; 5 s target) → also sets gateway model kill flag if "full stop" chosen. Release → held ops resume in order, or owner cancels each.

### 6.5 Policy refusal path (payroll) — AC-10
Chat: Flow drafter may only emit catalogue blocks; a request mentioning payroll yields a `domain: payroll` hint → api → policy `refuse(R-DOM-001: domain not in permission_set.domains)` → web renders fixed **RefusalNotice** naming the domain owner (from brain) with "Draft a request" (creates an email draft, not a send). API: `POST /v1/flows/{id}/versions` with a payroll action is validated by the same policy call at save and again at activation and on every run (INV-12), so direct API submission gets HTTP 422 with the same rule ID. Both paths audit `policy.refused`.

## 7. Totul adapter port and TotulSim

All capabilities are **[A]** until the 28 Nov spec. The brochure states Cloud Office (mail, calendars, contacts, files, notes), "compatible with your mail and calendar apps", VPS provisioning and monitoring, SOC/SIEM, and "REST API with OpenAPI, webhooks". Port design keeps every capability separate so a gap in one does not block the others.

```ts
// packages/totul-port/src/index.ts  (interfaces only; read vs write identities are separate types)
export interface TotulDirectoryRead {            // FR-BR-5, FR-TA-3
  listPeople(cursor?: string): Promise<Page<Person>>;   // start_date, manager_id, groups
  getPerson(id: PersonId): Promise<Person>;
  changesSince(token: SyncToken): Promise<{ changes: DirChange[]; next: SyncToken }>;
}
export interface TotulMailRead {                 // FR-TA-1, FR-IN-1
  list(folder: string, q?: Query): Promise<Page<MailHeader>>;
  get(id: MailId): Promise<MailMessage>;          // body goes to Reader, never straight to an LLM
  search(q: string): Promise<Page<MailHeader>>;
  getSentItem(ref: ExternalRef): Promise<MailMessage | null>;   // verifier/reconciler
  listSentBy(sender: Address, since: Date): Promise<MailHeader[]>;
}
export interface TotulMailWrite { send(m: SealedMail, idem: string): Promise<ExternalRef>; }       // actor only
export interface TotulCalendarRead {
  freeBusy(people: PersonId[], window: Interval): Promise<FreeBusy[]>;
  getEvent(ref: ExternalRef): Promise<CalEvent | null>;
  listRooms(): Promise<Room[]>;
}
export interface TotulCalendarWrite { createEvent(e: SealedEvent, idem: string): Promise<ExternalRef>; }
export interface TotulFilesRead  { stat(path: string): Promise<FileMeta | null>; get(path: string): Promise<Bytes>; }
export interface TotulFilesWrite { put(path: AllowListedPath, bytes: Bytes, sha256: string, idem: string): Promise<ExternalRef>; }
export interface TotulNotesRead  { list(owner: PersonId): Promise<Note[]>; }   // C: research desk input only
export interface TotulVpsDeploy {                // FR-TA-4
  deploy(slot: AllowListedSlot, artefact: { sha256: string; tarball: Bytes }, idem: string): Promise<{ version: string; url: string }>;
  rollback(slot: AllowListedSlot, toVersion: string): Promise<void>;
  current(slot: AllowListedSlot): Promise<{ version: string; sha256: string }>;
}
export interface TotulSecurityEvidence { forward(batch: AuditEvent[]): Promise<void>; }    // FR-TA-6 (C)
export interface TotulWebhooks {                 // FR-TA-3
  verify(raw: Buffer, headers: Headers): VerifiedEvent | Rejected;   // HMAC/signature, ts window, replay
}
export interface TotulAdapter {
  read: { directory: TotulDirectoryRead; mail: TotulMailRead; calendar: TotulCalendarRead; files: TotulFilesRead; notes: TotulNotesRead; vps: Pick<TotulVpsDeploy,'current'> };
  write: { mail: TotulMailWrite; calendar: TotulCalendarWrite; files: TotulFilesWrite; vps: TotulVpsDeploy; evidence: TotulSecurityEvidence };
  webhooks: TotulWebhooks;
  label: 'REAL' | 'SIM';
}
```
`read` and `write` are constructed by **different processes with different credentials**: `write` is only instantiable inside `services/core-actor` (CI rule: import of `@tamam/totul-port/write` outside `core-actor` and `totul-sim` fails lint).

### 7.1 Implementations and fallbacks

| Capability | Primary [A] | Fallback (if spec gap, decided in spike S0-01..04) | Disclosure |
|---|---|---|---|
| Directory | Totul REST + directory webhooks | Poll `listPeople` every 15 min; or CardDAV/LDAP read if exposed | "joiners detected by polling" |
| Mail read | Totul REST | IMAP (brochure: "compatible with your mail apps") with read identity | — |
| Mail send | REST send-as owner | SMTP submission as owner (delegated) → else as `tamam@` sender "on behalf of Noor" | sender identity shown on seal |
| Calendar | REST free/busy + create | CalDAV (`free-busy-query`, `PUT` event) | — |
| Files | REST files | WebDAV `PUT` to allow-listed folder | — |
| Notes | REST notes | not used (THIN research desk accepts upload instead) | — |
| VPS deploy | REST deploy/one-command provisioning to existing slot | **Pull agent** on the VPS (ours, ~150 LoC): polls core for artefacts, verifies Actor Ed25519 signature + sha256, swaps symlink; Actor "deploy" = publish signed manifest (OQ-D4 / ADR-118) | stated on test page |
| Security evidence | SIEM ingest API | Daily signed audit export file to allow-listed folder | — |
| Webhooks | HMAC-signed | poll (above) | — |

**Least privilege:** if Totul cannot scope the write identity (A-3), the Actor allow-list (`ops.actor_allowlist`) plus reconciler is the control, and the weaker scoping is disclosed (R3).

### 7.2 TotulSim [SIM]
- Package `packages/totul-sim`, implements `TotulAdapter` over Postgres tables in schema `sim` (per session tenant): people, mailboxes, messages, calendars, events, files, vps_slots, webhooks outbox.
- Fixture `fixtures/sandbox/v1/*.yaml`: ≈40 fictitious people at `example.test`, 3 upcoming joiners, one payroll owner, a boss chain, rooms, one VPS slot (FR-JS-1).
- **Side-panel actors**: endpoints act as Karim (approve link), Yusuf (open course, complete), "Add a new joiner" (emits `person.joined` webhook signed with the sim key) — fixed controls only.
- **Clock**: `sim_clock(tenant_id, offset)`; flow-runtime reads time via `Clock` port; sandbox clock controls advance offset and run due jobs; UI labels "sped up" (FR-JS-4).
- **Deploy**: writes artefact to `sim-sites` volume served by a static container at `/sim-site/<session>/<slot>/` with the same CSP as a Totul VPS; verifier fetches it.
- **Contract tests** (`packages/totul-port/contract`): the same suite runs against TotulSim in CI and against the real adapter nightly on the pilot tenant (read-only parts) — FR-TA-5 parity, T-TA-05. Every Sim call sets `sim=true` on audit events.

## 8. Flow runtime

### 8.1 Definition (closed catalogue, FR-AU-1)
```json
{ "flow": "new-joiner-course", "domain": "training",
  "blocks": [
    {"id":"t1","trigger":"person.joined","filter":{"group":"brain:grp_all_staff"}},
    {"id":"a1","action":"mail.send_template","template":"invite","to":"trigger.person","at":"first_working_day_after(start_date)"},
    {"id":"t2","trigger":"timer.after_days","from":"a1","days":21},
    {"id":"c1","condition":"not_completed","course":"brain:crs_ai_skills_v1"},
    {"id":"a2","action":"mail.send_template","template":"reminder","to":"trigger.person","max_per_person":1},
    {"id":"t3","trigger":"course.completed"},
    {"id":"a3","action":"notify.owner"},
    {"id":"t4","trigger":"schedule.monthly","day":1,"time":"09:00","tz":"Asia/Dubai"},
    {"id":"a4","action":"report.compile","then":"approval.request","to":"brain:per_karim"} ],
  "rate_limit": {"sends_per_day": 50} }
```
Recipients are always `trigger.person` or brain IDs (INV-2). JSON Schema + policy validate on every edit; each edit creates `flow_versions(version+1, state=draft)`.

### 8.2 Activation (FR-AU-7, FR-SC-5, INV-11)
Activate (fixed control) → policy (permissions, recipient class, domain) → approvers (owner + boss when mailing beyond owner's team) → standing approval sealed over `flow_versions.sha256` → Actor op `flow.register` (internal: sets `active`, registers triggers) → verifier reads registration → `active`. Editing an active flow creates a new draft version; the running version is untouched until the new one is activated, which retires the old one.

### 8.3 Durable timers (FR-RT-2, NFR-REL-1)
- graphile-worker jobs in Postgres; `job_key = idempotency_key = hash(flow_id, version, person_id, step_key[, period])`; `run_at` computed from the **Clock** port (real clock in pilot; offset clock in sandbox).
- **Week-1 invite:** on `person.joined`, create `flow.runs` + step `a1` with `due_at = first_working_day_after(start_date)` (or now if already past).
- **Week-3 reminder:** on `a1` done, schedule `t2` at `a1.done_at + 21d`; at fire time evaluate `not_completed` against confirmed completion facts; `max_per_person=1` enforced by unique idempotency key.
- **Monthly report:** a cron row per active version, `job_key = flow_id:version:YYYY-MM`; `report.compile` is deterministic SQL over Tamam's records (no LLM numbers); text framing by Composer optional, then `approval.request` → one-shot approval (held for approval per FR-AU-11).
- Exactly-once: job execution and step state transition in one transaction; the Actor's own `UNIQUE(idempotency_key)` is the second guard. Late fire → `flow.step.late {delay_ms}` audit event.
- **Gate per step:** brakes clear, flow version `active`, standing approval sealed and matching version, policy re-check with current permission version, rate limit (exceed → pause flow + alert, FR-AU-12).
- Dry run (FR-AU-6): same executor with `ActorPort = RecordingActor` (no network), renders every message and recipient; asserted zero `actor_ops` rows.

### 8.4 Signed completion tokens (FR-BP-6)
- Invite link: `https://<course-site>/?t=<token>`; token = base64url(`{jti, tenant, run_id, person_id, course_version, exp}`) + `.` + HMAC-SHA256 (key `core/completion/hmac`, rotated per course version; ADR-113).
- The course site (static, from template) posts `{t}` to `https://<app>/c/complete` (only form allowed, NFR-SEC-5).
- `completion` service: verify MAC, `exp` (default 120 days), `jti` exists and `used_at IS NULL` → set `used_at` (single use), emit `course.completed` → confirmed completion fact (`system:completion`) → `notify.owner` ≤ 5 min (FR-AU-10). Unsigned/replayed/expired → 400 + `completion.rejected` audit + cockpit "did not do" counter.

## 9. Brain service

- **Store:** §5.1. **Resolution** (FR-BR-2): deterministic pipeline: alias table → resolver function (e.g. `manager_of(current_user)`) → trigram over display names/aliases (≥0.6 [P]) → returns `{entity, provenance[], confidence, status}`; ambiguous → candidates for owner choice. No embeddings in the policy path (carries v0.9 ADR-005).
- **REST** (`/brain/v1`, service-token or user session, tenant-scoped):
  `GET /entities/{id}` · `GET /entities?kind=&q=` · `POST /resolve {phrase, context}` · `GET /facts?subject=&status=` · `POST /facts` (→ `proposed`) · `POST /facts/{id}/confirm|reject` (human session only) · `GET /permissions/{role}?version=` · `GET /joiners?window=30d`.
- **MCP** (streamable HTTP, read-mostly, FR-BR-6, INV-8): tools `brain.resolve`, `brain.get_entity`, `brain.search`, `brain.facts`, `brain.joiners`, `brain.permissions_for_me`, `brain.propose_fact` (always `proposed`). **No action tools** (T-MCP-03 lists the tool surface and fails on any write/act verb).
- **Directory sync:** ingest → `changesSince` → upsert entities + confirmed facts (`system:directory-sync`) → emit `person.joined` when a `start_date` enters the window.
- **Runtime memory boundary** (adr-runtime §6 Q5): Letta memory = persona, preferences, working cache; anything another component relies on must be a brain fact.

## 10. Tam runtime integration

- **Port** `packages/tam-runtime-port`: `createTam(user)`, `send(tamId, threadId, msg) → AsyncIterable<RuntimeEvent>`, `interrupt`, `spawnWorker(kind, input)`, `suspend/resume(threadId)`. Events: `token`, `tool_call`, `tool_result`, `component` (generative registry ID + props), `suggestion`, `status` (idle/thinking/working → Rive state).
- **Adapter 1 – Letta** [P ADR-107]: our own App Server instance (`letta server --listen`, JWT auth), local backend, pinned version; one agent per user, one conversation per thread. Tools injected: brain MCP, `propose_action`, `request_build`, `render_component`, `suggest_next_step`. Toolset otherwise `none`; `PreToolUse` deny rules for shell/file/network in resident Tams.
- **Adapter 2 – grok-build (build jobs only)**: `grok agent stdio` in a per-job container with only a scratch volume and gateway egress; produces a design-spec-conformant content bundle that **site-builder** turns into the artefact (the coding agent never produces the deployed template code; INV-13). Fallback: Letta-only, or deterministic builder with LLM text only (preferred for freeze safety [TEAM]).
- **Workers** are invoked by api, not by Tams' free will: Reader, Research worker, Composer, Flow drafter are gateway calls with fixed prompts and output schemas, so model quality is measurable on labelled sets (AC-2).
- **Park/resume** (FR-RT-4): api owns thread state; resume conditions are evaluated by flow-runtime-style watchers (`reply_received` from ingest, `event_ended` from calendar read, `approval_sealed` from approval) → thread `active` + Tam `resume(threadId)` with the stored context summary.
- T-ARCH-03: the scenario suite runs with a `FakeRuntime` adapter (scripted) to prove the safety core does not depend on the harness.

## 11. Model gateway

- `services/model-gateway` (TS, ~400 LoC): OpenAI-compatible `/v1/chat/completions` facade for internal callers; routes by **role** (`reader`, `research`, `composer`, `flow_drafter`, `tam`, `build`) to provider configs (`base_url`, model, region, price table) from vault refs.
- Defaults [P ADR-108]: `reader`/`flow_drafter` → DeepSeek-class with `response_format: json_schema`; `tam`/`composer` → Kimi-class or DeepSeek; fallback provider per role. Sovereignty option: self-hosted vLLM endpoint (same interface) on rented GPU; CPU estate hosts cannot serve these models.
- Structured output: schema validation in gateway; one repair retry; then `schema_ok=false` → caller marks "needs human".
- Tools: gateway **strips `tools`** for roles `reader`, `research` (fetch is done by worker code, not model tools), `composer`, `flow_drafter`.
- Metering: `rt.llm_calls` + audit `llm.call`; caps per tenant/session/day (sandbox: $1/session, $10/day [P]); cap hit → 429 to caller → UI "paused: budget".
- Kill switch: `model.halt` flag (all or per provider) checked per call; part of the brakes "full stop".

## 12. Realtime and streaming

- SPA ↔ api: **SSE** per user (`/v1/stream`) through Cloudflare Tunnel (SSE and WebSocket both pass; SSE chosen for simplicity and proxy friendliness [TEAM ADR-114]); heartbeats every 15 s; `Last-Event-ID` resume from a per-user ring buffer.
- Event sources: Postgres `LISTEN/NOTIFY` channels (`thread:{id}`, `brakes`, `approvals`, `runs`) and runtime streams. Message types: `tam.token`, `tam.component` (generative registry only; validated server-side against registry JSON Schemas before emit), `thread.state`, `approval.state`, `op.state`, `verify.result`, `brakes.state`, `run.step`.
- Mutations are plain POSTs to fixed endpoints; nothing in an SSE payload can trigger a mutation by itself (INV-9).
- Targets: first token < 1.5 s p50 [A], view switch < 300 ms p90 (client-side state cache, FR-WS-3).

## 13. AuthN/Z

- **AuthN** [P ADR-115]: pilot users sign in via **Totul SSO (OIDC)** if the spec offers it [A]; otherwise **Cloudflare Access** (free ≤50 users, one-time PIN to `@<pilot domain>` addresses) in front of the app hostname plus an app session cookie (HttpOnly, SameSite=Strict, 12 h). Judge sandbox: shared judge credential → new session tenant (FR-JS-1). Approval links require a signed-in session matching `sub`.
- **Roles:** `loop_owner`, `boss/approver`, `joiner` (no app access; tokens only), `it_admin`, `auditor` (read-only), `judge` (sandbox only, plays all roles via side panels). Role → modes/controls/action types/domains/recipient classes/publish targets from `brain.permission_sets` (versioned, FR-BR-7).
- **Enforcement points:** web hides modes/controls (UX only) → api checks role per endpoint → policy re-checks per action (authoritative). Service-to-service: per-service identities (mTLS on `core-net` with a Compose-local CA; DB role per service; vault AppRole per service; NFR-SEC-1).
- **Payroll-refusal path:** §6.5. Domain list per role is data; payroll appears only in the payroll owner's permission set, and no training-domain role can reach it via chat, API or palette.

## 14. Secrets

- **OpenBao** (open-source Vault fork) container, file storage on an encrypted volume, auto-unseal key held offline by Dante + Heph [P]; per-service AppRole; config files contain only **references** (`vault://kv/core/actor/totul_write`). [TEAM ADR-116]
- Secrets: Totul read identity (ingest/verifier/reconciler — separate instances), Totul write identity (actor only), approval envelope signing key, completion HMAC keys, link-signing key, model provider keys (gateway only), Cloudflare tunnel token (cloudflared only), backup age public key (backup job only; private key offline).
- Never in prompts, logs, brain, code or images: CI secret-scan (gitleaks) + log redaction filter; gateway refuses requests whose prompt matches secret patterns.
- **Per-agent secrets (ADR-124):** each Tam holds its own named secrets in a per-Tam OpenBao namespace `kv/tams/{tam_id}/`; the TamRuntime resolves `tam://` refs from the Tam manifest and injects them as `$NAME` env refs — the platform's native agent secrets vault, like Grok Bot's. A Tam can resolve only the names its manifest declares.
- Sandbox Compose project has **no Totul credentials at all** (TotulSim only).

## 15. Observability and metrics

- **Traces:** every audit event carries correlation IDs; consequential steps emit `*.start`/`*.end` with latency (FR-OB-1, NFR-OBS-1). Structured JSON logs (pino) with the same IDs; 14-day local retention.
- **Metrics from the audit log** (versioned SQL views, `audit.v_*`, FR-OB-2), all excluding `env='sandbox'` and `sim=true` for real-run counts:
  - `v_real_runs` (loop runs, operation runs split, AC-1); `v_unapproved_actions` (= reconciler findings + ops without sealed approval; must be 0, AC-4); `v_verify_rate`; `v_injection_flags`; `v_did_not_do` (refusals, held, rejected tokens); `v_time_to_done` per loop; `v_flow_funnel` (invites → reminders → completions, median days); `v_llm_cost` per run/day; `v_timer_lateness`; `v_kill_switch_latency`.
  - Metrics view shows value, n, date range, view version.
- **Alerts** (NFR-OBS-3): verify failed after retry, reconciler finding, kill switch engaged, flow paused, cap hit, chain verify failure, probe failure → email via Actor system sender + Telegram bot to the named owner [P alert channel].
- **Probes** (FR-OB-4, AC-8): GitLab scheduled pipeline every 5 min hits `/healthz` (pilot, sandbox); daily synthetic J3+J5 run in a fresh sandbox session.

## 16. Deployment topology

```mermaid
flowchart LR
  subgraph cf["Cloudflare"]
    p1["Pages: app (pilot)"]
    p2["Pages: sandbox app"]
    w["Worker: headers, gate,\ncompletion rate-limit"]
    t["Tunnel"]
    r2[("R2: encrypted backups,\naudit anchors")]
  end
  subgraph hostB["Estate host B (4c/7G) — recommended [P ADR-106]"]
    cfd["cloudflared"]
    subgraph pilot["compose project tamam-pilot"]
      ap["api, brain, ingest, flow, completion,\nbuilder, reader, research, gateway,\ntam-runtime(letta), core-*"]
      pgp[("postgres: tamam_pilot")]
    end
    subgraph sbx["compose project tamam-sandbox"]
      as["same images, TotulSim,\nsim-sites static server"]
      pgs[("postgres: tamam_sandbox")]
    end
    bao["openbao"]
    bk["backup job"]
  end
  totulR["Totul tenant (pilot)"]
  vps["Totul VPS slot(s):\ncourse sites (+ pull agent fallback)"]
  p1 --> w --> t --> cfd
  p2 --> w
  cfd --> ap
  cfd --> as
  ap --> totulR
  ap --> vps
  bk --> r2
```

### 16.1 Host recommendation and sizing [P ADR-106]
**Recommend estate host B (4c/7G, 248 GB, idle), with host A as the documented DR target.**
- Isolation: host A already runs 17 estate containers; Tamam is exposed to judges until May 2027 and must not share a blast radius or resource contention with the estate (originality story: estate is tooling, never runtime).
- Fit: no model inference on host (models are remote APIs), so the load is Node services + Postgres + Letta agents.

| Service (both projects unless noted) | RAM budget | CPU |
|---|---|---|
| Postgres ×2 (shared_buffers 256 MB each) | 1.0 GB | 1 |
| api, brain, ingest, flow, completion, builder, gateway, core-* (Node, ~120 MB each ×~10 ×2, idle-heavy) | 2.0 GB | 1 |
| Letta App Server + resident agents (pilot ≈8 users, sandbox lazy-load, idle unload after 30 min) | 1.5 GB | 0.5 |
| Build worker container (max 1 concurrent, 768 MB limit) | 0.8 GB | 1 |
| OpenBao, cloudflared, sim-sites, backup | 0.3 GB | 0.2 |
| OS + headroom | 1.4 GB | — |
| **Total** | **≈7 GB** | 4 |

This is tight. **Stop rule:** S2 load test (5 concurrent judge sessions + pilot) at p95 RAM > 85% or swap > 500 MB → move the stack to host A (Compose is portable; restore from backup takes < 1 h) and cap A usage with cgroup limits (`mem_limit` total 5 GB). Disk: < 20 GB expected through May 2027.

### 16.2 Backup and DR
- Nightly `pg_dump -Fc` per DB + blob volume tar → `age`-encrypted → Cloudflare R2 (free 10 GB) [P ADR-121]; 14 daily + 8 weekly; Letta storage dir + MemFS git included.
- Daily audit anchor (`audit.anchors` last hash per tenant) pushed to R2 and committed to a GitLab `anchors` repo (tamper evidence off-host).
- **RPO 24 h** (pilot), **RTO 2 h** to host A. Quarterly restore drill; first drill before freeze (S2).
- OpenBao snapshot included (encrypted); unseal keys offline.

### 16.3 Sandbox isolation and reset (FR-JS-1/5)
- Separate Compose project, network, database, vault namespace and hostname; sandbox images are the **same digests** as pilot (FR-JS-2), with `TOTUL_ADAPTER=sim`.
- Login → `tenant_id = sbx_<ulid>` → load fixture from a pre-built `COPY` snapshot (target < 2 s) → RLS isolates; **reset** = delete rows `WHERE tenant_id = $1` across schemas via reset role + reload fixture (target < 10 s, A-8); idle expiry 4 h (cron sweeper).
- Caps: model $1/session, $10/day, 20 concurrent sessions, Turnstile on login [P].
- Upkeep to **May 2027** (R9): pinned images, weekly automated dependency/CVE check (no auto-upgrade), monthly manual check, named owner (proposed Daedalus, Heph on-call).

## 17. Cost estimate [ILLUSTRATIVE]

Assumptions (all [ILLUSTRATIVE]): hosted DeepSeek-class at ~$0.30/M input and ~$0.50/M output tokens; Kimi-class at ~$0.60/M in, ~$2.50/M out; one loop run (research → deck → mail → design → build → publish → flow) ≈ 600k in / 80k out tokens, 70% DeepSeek-class; one operation run (invite/reminder/notify) ≈ 0 tokens (templates) to 10k; judge session ≈ 250k in / 30k out; estate host and Cloudflare free tier already available.

| Item | Monthly (pilot Dec 2026) | Monthly (sandbox Jan–May 2027) |
|---|---|---|
| Cloudflare Pages/Workers/Tunnel/Access/R2 | $0 (free tier) | $0 |
| Estate host B (existing) | $0 incremental (power/ops not costed) | $0 |
| Models: 40 loop runs × ~$0.30 | ~$12 | — |
| Models: Tam chat, Reader, labelled sets, injection suite, CI scenario runs | ~$30–60 | ~$5 (daily synthetic) |
| Models: judge sessions (≈100/month × ~$0.12, cap $1) | — | ~$12 (≤$300 hard cap at $10/day) |
| **Total** | **≈$45–75** | **≈$20, capped** |
| Optional sovereignty: self-hosted vLLM on a rented GPU (e.g. ~$1.5–2.5/h, 8 h/day for demo days) | +$300–600 | not recommended |

## 18. Requirement coverage notes
- **NFR-REL-2** (outage): ops queue in graphile-worker; UI shows "waiting on Totul / model"; alert after 15 min.
- **NFR-DP-1/2/4**: bodies only for owner-started threads; 90-day redaction job; TLS everywhere (Cloudflare edge + tunnel; mTLS core-net); LUKS/encrypted volume on host [A: host disk encryption to be checked]; `tenant_id` + RLS.
- **NFR-SOV-1/2**: Tamam store on the estate host in-jurisdiction [A: host location]; model region recorded per call and disclosed.
- **FR-RD/PE/DS (THIN)**: api + gateway workers + fixed templates; deck PDF rendered server-side (Playwright-free: `pdfkit`-based renderer [TEAM]) so the PDF hash is the sealed attachment hash (FR-PE-3).

## 19. Risk deltas vs 03-requirements §11

| ID | Delta | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| R15 (new) | **Host B undersized** (7 GB) with pilot + sandbox + Letta agents. | M | M | Budget §16.1, idle unload, 1 build at a time, S2 load test, move to host A by stop rule. | Heph |
| R16 (new) | **Letta local backend experimental** (adr-runtime) → data loss or protocol churn in the window and to May 2027. | M | H | Pin version; back up storage dir; brain is the source of truth; FakeRuntime keeps core testable; Letta-only fallback for build. | Daedalus |
| R17 (new) | **Single host = single point of failure** for sandbox uptime ≥99% (NFR-REL-3) through May 2027. | M | M | DR to host A within 2 h; probes; honest SLO on disclosure page. | Daedalus |
| R18 (new) | **Approver identity on links**: if Totul SSO absent, Cloudflare Access OTP is the identity proof. | L | M | Sign-in bound to `sub`; disclose; four-eyes for publish external. | Heph |
| R19 (new) | **Exfiltration via research fetch URLs** (model-chosen URLs carry data). | L | H | Research worker gets no private data; egress proxy strips query strings for non-allow-listed hosts; INJ cases. | Daedalus |
| R2 (changed) | Totul gaps now have named protocol fallbacks (IMAP/SMTP/CalDAV/WebDAV, pull agent) — likelihood of a **blocking** gap drops H→M; impact unchanged. | M | H | §7.1 | Heph |
| R6 (changed) | Runtime choice decoupled: core and scenario tests run on FakeRuntime; decision slip no longer blocks S1 core. | M | L | ADR-107 | Daedalus |
| R9 (changed) | Sandbox upkeep cost now capped [ILLUSTRATIVE ≤$300/month hard cap], residual risk is ops attention. | M | M | §16.3 | Daedalus |
