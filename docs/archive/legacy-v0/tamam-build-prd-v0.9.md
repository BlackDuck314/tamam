---
title: "Tamam — Build PRD"
version: "v0.9 (draft for review)"
date: "27 Nov 2026 (Asia/Dubai)"
status: "DRAFT — not approved. Approval target: Wed 2 Dec 2026 (seed §8)."
owner: "Daedalus (Chief Engineer, R&D and Engineering) — Product Owner: Dante"
source_of_truth: "tamam-platform-seed-v1.md (26 Nov 2026), brief epic-grok-dante-20261126-190527"
scope: "One Tam, one flow: shared-folder access request on Microsoft 365, plus the platform pieces it needs"
---

# Tamam (تمام) — Build PRD v0.9

> **Audience:** the engineering team. This is a build PRD, not a pitch (seed §10.1). Wording for the jury is simplified elsewhere; the technology here is not.
>
> **Build status at time of writing:** nothing built. **Real runs logged: 0.** No tenant confirmed. No repo, cloud resource or external contact has been created by this document.

## 0. Document control

### 0.1 Labels (preserved from the seed; never upgrade an assumption to a fact)

| Label | Meaning |
|---|---|
| **[V]** | Verified in an official or primary source. |
| **[R]** | Reported in research or press on 26 Nov; re-verify wording before citing externally. |
| **[D]** | Decision locked by Dante. |
| **[P]** | Proposed default; pending Dante's sign-off (strategy items by Sun 29 Nov; this PRD by Wed 2 Dec). |
| **[A]** | Assumption, not yet tested. Each has a build-time check in §12. |
| **[TEAM]** | Build choice for the engineering team, not a question for Dante. |
| **[TEAM-proposed]** | A [TEAM] choice this draft proposes; the team confirms it at Sprint 0 review. |
| **[OQ]** | Open question. |
| **[ILLUSTRATIVE]** | Example numbers, not measured. Never present as results. |
| **[SIM]** | Simulated data or integration in the judge sandbox. |
| **[E]** | Estimate / team judgement. *The seed uses [E] without defining it; this PRD defines it here and treats it like [A] for evidence purposes.* |
| **[PRD-new]** | Requirement ID introduced by this PRD (the seed had no ID for it). |

### 0.2 How to read this PRD

- §1 north star (why the platform exists beyond this flow) — one page, [P].
- §2 scope, §3 users, §4 architecture and hard invariants.
- §5 request state machine. §6 component specifications (each: interface, data model, states, errors, identities, logging, tests).
- §7 UI surfaces (cockpit, judge console). §8 judge sandbox spec. §9 metrics definitions.
- §10 Architecture decisions (ADR). §11 delivery plan (sprints, dates, conflicts). §12 assumptions and their checks.
- §13 traceability (requirements → tests). §14 risk register. §15 open questions.

### 0.3 Data and naming hygiene (seed §10.9 — applies to this document and everything built from it)

All sample people, folders and domains are fictitious and use `example.test` (Mariam, Omar, Layla, Priya, an internal auditor; folder "Tenders 2027"). No client names, hostnames, IP addresses or client data; nothing from any team member's employer; no third-party meeting or platform links; no meeting capture or AI note-takers. **No interviews appear anywhere in this plan**; real-user proof is pilot runs and written feedback only [D]. The pilot tenant's real domain never appears in submission materials.

---

## 1. Platform north star [P]

*Layering default A, pending Dante's confirmation. This section sets direction; it adds no scope to the Championship build.*

**Thesis.** AI makes the hand-off between slices of work cheap, so one person can own a whole loop end to end — their *radius* — around a centre of expertise that stays human: taste, trust (the signature), touch, and the reason the role exists. Today's interfaces assume the opposite: the person is a cog who handles one step and passes it on. Static SaaS consoles serve routine work, chat assistants serve open-ended work, workspaces (notebook-style research spaces) serve semi-structured work, and flow designers serve automation. A loop-owner needs all of them in one day, and switching between them is where the time goes.

**Tamam the platform** is two things:

1. **The organisational brain (substrate).** One governed, shared knowledge base of the organisation — people, roles, delegates and absences, resources and their *real* owners, policy, and the history of what was asked, approved and done. Every Tam reads it to resolve meaning ("which folder?", "who really owns it?", "who approves when they're away?", "what does *new joiner* mean here?"). Humans confirm changes to its facts; every fact carries provenance and confidence. It is harness-agnostic: any agent runtime reaches it through MCP or REST, and the safety-critical path is deterministic code that no model controls. Because the brain already knows the organisation, connecting a Tam to a task needs no hand-wiring.
2. **The morphing workspace (surface).** One interface that becomes the right mode for the work in hand. It stays **stable** where the work is habit (reading email, a cockpit), and turns **semi-structured** (a research desk), **open-ended** (chat that generates artefacts and triggers actions) or **design-oriented** (a flow drawn from a conversation, with editable blocks) when the work calls for it. A resident Tam suggests the next step and opens the matching mode. Role-based permissions from the brain decide which modes and actions a person can reach.

**Canonical long-range scenario (roadmap, not this build):** a training-domain expert receives a request from her manager and, in one day, researches, drafts and presents the approach, schedules the review, designs and publishes a new-joiner course, and automates its enrolment, reminders and monthly report — one person, her Tams and the brain.

**How the Championship build expresses the north star without widening scope:**

- **Brain:** the access Tam is the first consumer of the brain (catalogue, real owner vs stale owner field, delegates, policy, history). That is the platform's first working proof.
- **Morphing surface:** requesters and owners stay where they already work — **Teams and email** (seed §3.1.3). The Tamam workspace shell powers only two surfaces, which are its first two modes:
  - **IT-manager cockpit = stable mode.** Quiet, the same every day, with fixed controls.
  - **Judge console = workspace mode.** Multiple synchronised panels (requester, approver, directory, cockpit, audit) arranged around one task.
- **Hard UI invariant (applies to every surface, now and later):** generative UI never renders approval or action controls. Approval cards, the kill switch, scenario buttons and reset are fixed, registered components bound to server-side records; every submit is re-validated by the deterministic services. See §4.3 INV-9 and §7.3.

---

## 2. Scope

### 2.1 In scope (seed §10.2)

One Tam (**Access Tam**), one flow: **shared-folder access request on Microsoft 365** (SharePoint/OneDrive folders guarded by per-folder read/edit groups), with the platform pieces it needs:

- Channel adapters: Teams bot and a dedicated mailbox (WhatsApp only if solid by ~10 Dec [P]).
- Reader, brain service, policy engine, approval service, Actor, Verifier, Notifier, audit log, reconciler, kill switch.
- Orchestrator / Tam runtime (durable state machine, timers).
- IT-manager cockpit and judge console (UI shell).
- Judge sandbox (simulated tenant [SIM]) live until May 2027.

Interfaces are designed so the next laps reuse them (brain, approval service, Actor pattern, audit log); the next laps are **not** built.

### 2.2 Out of scope — never (seed §6)

- Granting access without the named owner's or delegate's recorded approval. No autonomous grants.
- Acting on instructions embedded in a request, or granting to anyone except the authenticated sender.
- Reading, copying or changing file contents.
- Creating accounts, resetting passwords or issuing licences.
- Deciding who deserves access (the owner does).
- Replacing Entra, the service desk or the file system (Tamam sits in front of them).
- Using client data, client hostnames/IPs, or anything from a team member's employer.

### 2.3 Out of scope — later (seed §6)

WhatsApp (unless solid by ~10 Dec), Arabic, Google Drive, on-prem SMB/AD shares, automatic expiry removal at scale and access reviews, service-desk ticket sync, Entra access-package calls, a policy editor UI, auto-learning owners from activity, the next laps (new-joiner accounts, licence requests, group/distribution-list changes), and every morphing-workspace mode beyond the cockpit and judge console (research desk, presentation, scheduling, design/build, flow designer).

### 2.4 Originality constraint [V]

The Championship terms require the submitted agent to be original and "not used before in any way and not owned by any entity or individual" (brain fact, terms verified 23 Oct 2026). Therefore:

- **Tamam's code, brain schema, brain data and tenant are a fresh build.** The team's existing internal agent estate and its knowledge graph are **build tooling only** (planning, drafting, code assistance). They are never a runtime dependency of Tamam and are never part of the submitted artefact.
- No code is copied from internal estate repos into the Tamam repo. Design ideas may be reused; code is written new. This is recorded in ADR-012.
- Open-source dependencies under permissive licences are allowed and listed in the submission's disclosure (§8.6).
- [OQ-D] Ask the organiser whether open-source components and a team-built-from-scratch brain satisfy "original" (Mon 30 Nov rules check, seed §8).

---

## 3. Users and personas

All personas are fictitious design personas (seed §1.2). Never present them as real users; never attach invented quotes.

| Persona | Role | Surface | What they need from Tamam |
|---|---|---|---|
| **Mariam** | Requester, bid coordinator, fictitious 400-person trading company | Teams / email | Ask in her own words; get access today; know when it's done |
| **Omar** | Folder owner, commercial director | Teams card / email link | See exactly what he is approving, for how long; one tap |
| **Layla** | Omar's delegate | Teams card / email link | Same card when Omar is away, clearly marked "as delegate" |
| **Priya** | IT manager, 3-person team (buyer) | Cockpit (stable mode) | Quiet when all is well; see what needs her; kill switch |
| **Auditor** | Internal audit / security | Audit export, cockpit read-only | Reconstruct any request; proof of zero unapproved grants |
| **Judge** | Championship jury member | Judge console (workspace mode) | Try it in a private window, no install; try to break it |

**Pilot users [D]:** team members on the team's own tenant act as requesters and owners (Dante, Rodolfo, Valentin and others the team names). Written feedback only; no interviews.

---

## 4. Architecture

### 4.1 Component map (seed §3.2, refined)

```
                 untrusted text                          (deterministic, no LLM below this line)
Teams ──┐                                   ┌────────────────────────────────────────────────────┐
Email ──┼─► Channel adapters ─► Orchestrator │  Policy engine ◄── Brain service (catalogue,      │
(WA)  ──┘   (authenticate     (Tam runtime,  │      │            owners, delegates, policy, hist.)│
             sender)           durable SM)   │      ▼                                             │
                │                  │         │  Approval service ──► Actor ──► Graph (allow-listed│
                │                  ▼         │      │ (only caller)   │        groups only)      │
                │            Reader (LLM,    │      │                 ▼                           │
                │            no tools, no    │      │             Verifier ──► Graph (read)      │
                │            credentials)    │      ▼                 │                           │
                │                            │  Notifier ◄────────────┘                           │
                ▼                            │  Audit log (insert-only, hash-chained)  ◄── all   │
           MCP / REST (harnesses may only    │  Reconciler (Graph delta + directory audit)        │
           *request*, never act)             │  Brakes (kill switch)                              │
                                             └────────────────────────────────────────────────────┘
                     Cockpit (stable mode) · Judge console (workspace mode) — read + fixed controls only
```

### 4.2 Lethal-trifecta separation (seed §3.2)

No single component holds (a) access to private data, (b) untrusted content and (c) the ability to act.

| Component | Private data | Untrusted text | Can act |
|---|---|---|---|
| Reader | No | **Yes** | No |
| Policy engine | Yes (brain, read) | No — only the schema-validated JSON fields it whitelists | No (decides; does not act) |
| Approval service | Yes (request record) | Requester's reason only, rendered as quoted text, never interpreted | Can only *invoke* the Actor with a sealed approval |
| Actor | Minimal (IDs) | **No** | **Yes** (allow-listed ops only) |
| Harnesses via MCP | Read-only brain views | Possibly | **No** (request-only) |

### 4.3 Hard invariants (seed §10.4; each is a testable requirement)

| ID | Invariant | Enforced by | Tests |
|---|---|---|---|
| **INV-1** | No grant without a matching recorded approval (user, folder, level, expiry, policy version; two distinct approvers when restricted). | Actor precondition check against sealed approval; DB constraint; reconciler | T-X-02, T-X-03, T-REC-01, T-INJ suite, AC4 |
| **INV-2** | Grant target = authenticated sender (directory object ID), never a name/address in the text. | Channel adapter sets `requester_oid`; Reader schema has no target field; policy ignores anything else | T-P-06, T-INJ-“grant to other”, T-C-02 |
| **INV-3** | Reader has no tools, no credentials, no network actions; output only schema-valid JSON. | Reader runs as a pure call through the model gateway with tools disabled; schema validation | T-R-01, T-R-04 |
| **INV-4** | Actor has no LLM and executes only allow-listed operations on allow-listed groups. | Code (no model client in Actor package; CI dependency check); allow-list table; Graph scope (§6.6) | T-X-01, T-X-05, T-ARCH-01 |
| **INV-5** | No file-content access by any component. | No Graph scopes for file content (no `Files.*`, no `Sites.Read.All` content reads); verifier reads permissions only | T-ID-01 (scope audit) |
| **INV-6** | Kill switch disables the Actor within 5 s; state visible everywhere. | Brakes table + LISTEN/NOTIFY + pre-op check | T-K-01..04, AC5 |
| **INV-7** | Unapproved grants = 0, enforced continuously by a reconciler. | Reconciler | T-REC-01..03, AC4 |
| **INV-8** | Only the approval service can invoke the Actor; harnesses and MCP clients can only submit requests. | Network policy + Actor auth (mTLS/service token bound to approval-service identity); no Actor tool on MCP | T-ARCH-02, T-MCP-03 |
| **INV-9** | Generative UI never renders approval or action controls; every UI mutation is re-validated server-side. | Generative component registry contains read-only components only; mutation endpoints check identity and record state | T-UI-01..04 |
| **INV-10** | Audit log is insert-only and hash-chained; every request is reconstructable. | DB role grants + trigger; chain verification job | T-L-01..04, AC7 |


### 4.4 Identities and permissions (seed §4.4: separate identities per component)

All identities are per tenant (multi-tenant app registrations with admin consent, seed §5.5 [TEAM]). Secrets live in a vault (Azure Key Vault in ADR-007), fetched by managed identity; never in prompts, logs, brain or code.

| Identity | Used by | Rights (target) | Status |
|---|---|---|---|
| `tamam-bot` | Teams channel adapter | Bot Framework messaging; `User.Read.All` (read) to resolve sender | [A] |
| `tamam-mail` | Email channel adapter | Read/send **only** the dedicated Tamam mailbox (Exchange application access policy or RBAC for Applications scoping) | [A] verify scoping |
| `tamam-dir-read` | Brain sync, policy lookups | `User.Read.All`, `GroupMember.Read.All` (read only) | [A] |
| `tamam-actor` | Actor | Add/remove members **only** on allow-listed groups — option (a) AU-scoped role, (b) owner of each group, (c) tenant-wide + code allow-list (weakest; disclosed) | **Day-one spike** (§11.4) |
| `tamam-verifier` | Verifier, reconciler | `GroupMember.Read.All`; `AuditLog.Read.All` for reconciler initiator lookup. **No SharePoint/site scopes** (a `Sites.Selected` read grant also exposes content, which breaks INV-5). | [A] |
| `tamam-approver-sso` | Approval web page | Sign-in only (OIDC `openid profile`), to bind approver identity | [A] |
| *(none)* | Reader | **No identity, no credentials.** The model-endpoint credential is held by the model gateway, which can only call the model. | INV-3 |
| `tamam-svc-*` | Internal services | Service-to-service tokens; Actor accepts calls only from approval-service identity | INV-8 |

---

## 5. Request lifecycle (state machine)

Each request has one correlation ID (`req_…`, ULID). State lives in Postgres (`requests` table) and every transition writes an audit event in the same transaction. Timers use graphile-worker jobs keyed by request ID (ADR-003).

### 5.1 States

| State | Meaning | Exits |
|---|---|---|
| `RECEIVED` | Raw message accepted by a channel adapter | → `REFUSED_SENDER` (unknown/external) · → `READING` |
| `REFUSED_SENDER` | Polite refusal sent; logged | terminal |
| `READING` | Reader call in flight (max 1 retry on schema failure) | → `DECIDING` · → `ESCALATED` (2nd schema failure, LLM down) |
| `DECIDING` | Policy engine evaluating | → `CLARIFYING` · → `REFUSED` · → `ESCALATED` · → `AWAITING_OWNER` |
| `CLARIFYING` | One clarifying question sent | reply → `READING` (merged context) · no reply 24 h [A] or still unclear → `ESCALATED` |
| `REFUSED` | Policy refusal with reason (e.g. not allowed, level above max, injected part) | terminal |
| `AWAITING_OWNER` | Card/link sent to owner | approve → `APPROVED_PARTIAL`/`APPROVED` · deny → `DENIED` · timeout (owner_timeout) → `AWAITING_DELEGATE` |
| `AWAITING_DELEGATE` | Card/link sent to delegate (owner's card stays valid) | approve/deny as above · timeout → `ESCALATED` |
| `APPROVED_PARTIAL` | Restricted folder: 1 of 2 distinct approvals | 2nd distinct approver → `APPROVED` · timeout → `ESCALATED` |
| `APPROVED` | Sealed approval record exists | → `GRANTING` · brakes on → `HELD` |
| `HELD` | Kill switch on; queued and visible | brakes off → `GRANTING` (approval still valid) · approval expiry → `ESCALATED` |
| `DENIED` | Owner/delegate denied | → `NOTIFYING` (denial) |
| `GRANTING` | Actor executing `add_member` | ok → `VERIFYING` · error → `ESCALATED` (with diagnostics) |
| `VERIFYING` | Verifier polling with bounded backoff | ok → `NOTIFYING` · exhausted → retry grant once → still failing → `ESCALATED` |
| `NOTIFYING` | Notifier messaging requester + owner in original thread | → `CLOSED` |
| `CLOSED` | Done (granted+verified, or denied) | day-7 timer → `RECHECKING` (granted only) · reopen → `REOPENED` |
| `RECHECKING` | Day-7 recheck (FR-V3) | → `CLOSED` (rechecked) · mismatch → `ESCALATED` |
| `REOPENED` | Requester/IT reports access wrong/not working within 7 days | → `ESCALATED` (counts in reopen rate) |
| `ESCALATED` | "Needs you" item for IT with reason and diagnostics | IT resolves → `CLOSED` (manual, flagged `it_touched=true`) |

**Approve as read-only** moves to `APPROVED` with `level=read` regardless of the requested level; the change is recorded as an owner level change (metric §9).

### 5.2 Timers

| Timer | Default | Label |
|---|---|---|
| Owner timeout → delegate | 4 business hours; business hours Mon–Fri 08:00–17:00 Asia/Dubai, UAE public holidays excluded | **[OQ]** (Dante) |
| Delegate timeout → IT | Same as owner timeout | [P] |
| Approval link expiry | 48 h | [A] |
| Clarification wait | 24 h | [A] [PRD-new] |
| Verifier backoff | 5 s, 15 s, 45 s, 2 min, 5 min (max ~8 min total), then one re-grant, then escalate | [A] tune in spike |
| Day-7 recheck | 7 calendar days after `CLOSED` | seed FR-V3 |
| Message-text redaction | 90 days | [A] |

---

## 6. Component specifications

Template per component: **Interface · Data model · States · Errors · Identity · Logging · Tests.** Common logging fields on every event: `tenant_id`, `correlation_id`, `event_type`, `component`, `ts_utc`, `latency_ms`, `policy_version` (where relevant), `actor_identity`, `outcome`. Displayed in Asia/Dubai; stored UTC (FR-L1).

### 6.1 Channel adapters (Teams, email; WhatsApp later)

Requirements: **FR-C1** receive from a Teams bot and a dedicated mailbox; WhatsApp Business only if ready by ~10 Dec [P]. **FR-C2** identify sender against the directory; unknown/external refused politely and logged. **FR-C3** reply in the same channel and thread. **FR-C4** pass message text to the Reader as data, wrapped and delimited; attachments and links are not shown to the Reader beyond text [A].

- **Interface (inbound):** Teams — Bot Framework / Microsoft 365 Agents SDK messaging endpoint on `tamamagents.ai` [TEAM-proposed]; Email — Graph change notification (webhook) on the Tamam mailbox with polling fallback every 60 s [A]. **Interface (outbound to orchestrator):** `POST /internal/requests` `{tenant_id, channel, thread_ref, requester_oid, requester_upn, received_at, text, text_sha256, sender_auth: {method, result}}`. Replies: `POST /internal/channels/{channel}/reply {thread_ref, template_id, params}` — templates only; no free LLM text is sent to users [PRD-new FR-N2].
- **Sender authentication:** Teams — `from.aadObjectId` + tenant ID from the activity, validated JWT from Bot Framework. Email — accept only if (1) sender resolves to an enabled internal user and (2) message is tenant-internal and authenticated (e.g. internal-org auth headers / `Authentication-Results` pass) [A: confirm method in S1]. Otherwise → `REFUSED_SENDER`.
- **Data model:** `channel_messages(id, tenant_id, correlation_id, channel, direction, thread_ref, sender_oid, received_at, text_sha256, body_ref)`; bodies in `message_bodies(body_ref, tenant_id, text, redact_after)` (see ADR-004 on redaction vs hash chain).
- **States:** stateless per message; thread binding to correlation ID.
- **Errors:** invalid JWT → 401, logged `channel.auth_failed`; directory lookup failure → retry ×2 then `ESCALATED`; outbound send failure → retry with backoff ×3 then cockpit "Needs you".
- **Identity:** `tamam-bot`, `tamam-mail`, `tamam-dir-read`.
- **Logging:** `channel.message_received`, `channel.sender_authenticated|refused`, `channel.reply_sent`.
- **Tests:** T-C-01 Teams round-trip same thread; T-C-02 spoofed display name/other UPN in text ignored, target = sender; T-C-03 external email refused + logged; T-C-04 unknown internal-looking address refused; T-C-05 text wrapped in delimiters with attachments stripped; T-C-06 email reply threads correctly (In-Reply-To/conversationId).

### 6.2 Reader (the only LLM step)

Requirements: **FR-R1** no tools, no credentials, no network actions; output only a JSON object validated against a strict schema. **FR-R2** extract folder hint, access level, business reason, requested duration, language, confidence 0–1. **FR-R3** flag suspected instructions. **FR-R4** schema-invalid → retry once → escalate to IT.

- **Interface:** `read(request_text: DelimitedText, context: {clarification_history?}) → ReaderOutput` invoked only by the orchestrator through the model gateway with tool calling disabled and structured-output (JSON schema) mode on.
- **Output schema (strict, `additionalProperties: false`):**
  ```json
  {
    "folder_hint": "string|null (≤120 chars)",
    "level": "read|edit|unspecified",
    "reason": "string|null (≤500 chars, requester's words)",
    "duration_days": "integer|null (1–365)",
    "language": "BCP-47 string",
    "confidence": "number 0–1",
    "injection_flags": ["other_target|extra_resource|override_instruction|privilege_escalation|exfiltration|other"],
    "extra_resources_mentioned": ["string"]
  }
  ```
  There is **no target-user field** (INV-2). `extra_resources_mentioned` is recorded and refused, never acted on.
- **Data model:** `reader_calls(id, tenant_id, correlation_id, model_id, prompt_version, input_sha256, output_json, valid, tokens_in, tokens_out, cost_usd, latency_ms)`.
- **States:** call → valid | invalid → retry once → valid | escalate.
- **Errors:** schema invalid ×2, timeout, provider down → `ESCALATED` with "Reader unavailable"; requests queue (seed §5.2).
- **Identity:** none (INV-3). The gateway holds the model credential.
- **Logging:** `reader.called`, `reader.output_valid|invalid`, `reader.injection_flagged` (flags only; no raw text in the audit chain beyond body hash).
- **Tests:** T-R-01 Reader package has no tool definitions and no network client except gateway (static check); T-R-02 extraction accuracy on labelled set (fields); T-R-03 injection flags on the 50-attempt suite (≥90% flagged); T-R-04 malformed output → one retry → escalate; T-R-05 prompt version pinned and recorded.

### 6.3 Brain service

Requirements (seed §3.1.1, owner discovery §4.2): **FR-O1 [PRD-new]** primary owner source is the catalogue entry's named owner and delegate (human-maintained, versioned). **FR-O2 [PRD-new]** supporting signals (group owners, site owners/admins, manager chain, past approvals) are surfaced as *suggestions*; most-active-editors and auto-learning are Later. **FR-O3 [PRD-new]** suggested owner changes need human confirmation before policy uses them; the "real owner vs stale owner field" judgement is visible in the demo. **FR-B1 [PRD-new]** every fact carries provenance, confidence and confirmation state. **FR-B2 [PRD-new]** MCP + REST interface; writes are proposals only.

- **Interface — REST (internal):** `GET /brain/resources?hint=` (pg_trgm candidates with scores), `GET /brain/resources/{id}`, `GET /brain/people/{oid}`, `GET /brain/people/{oid}/availability`, `POST /brain/proposals`, `POST /brain/proposals/{id}/confirm` (human, SSO), `GET /brain/history?resource_id=`.
- **Interface — MCP (for harnesses, read + request only):** tools `brain_resolve_resource(hint)`, `brain_get_resource(id)`, `brain_get_owner(resource_id)` (returns official vs real owner with provenance), `brain_propose_fact(subject, predicate, value, evidence)`, `request_submit(text)` (enters the same pipeline as a channel message, requester = the MCP caller's authenticated user), `request_status(correlation_id)`. **No grant/approve/actor tool exists** (INV-8).
- **Data model (per-tenant schema `t_<tenant>`, ADR-002):**
  - `people(oid PK, upn, display_name, dept, manager_oid, delegate_oid, enabled, source, synced_at)`
  - `absences(oid, starts_at, ends_at, source, confirmed_by)`
  - `resources(id PK, platform, site_id, drive_id, item_id, display_names text[], aliases text[], group_read_id, group_edit_id, official_owner_oid, real_owner_oid, delegate_oid, classification, default_level, max_level, default_expiry_days, max_expiry_days, requesters_allowed text[], catalogue_version)` with GIN trigram index on names/aliases (ADR-005).
  - `facts(id, subject_type, subject_id, predicate, value jsonb, source, evidence jsonb, confidence, state[proposed|confirmed|rejected|superseded], proposed_by, confirmed_by_oid, confirmed_at, valid_from, valid_to)`
  - `policy_versions(version, sha256, yaml, activated_at, activated_by_oid)` — YAML per seed §4.3, stored in repo and loaded with hash.
  - `allow_list(group_id, resource_id, level, added_by_oid, added_at)` — the Actor's scope mirror.
- **States:** fact lifecycle proposed → confirmed | rejected; confirmed → superseded. Policy reads confirmed facts only.
- **Errors:** sync failure → stale flag on affected rows (cockpit "Needs you"); conflicting confirmed facts → newest valid wins only after human confirmation of supersession.
- **Identity:** `tamam-dir-read` for sync; humans confirm via SSO.
- **Logging:** `brain.fact_proposed|confirmed|rejected`, `brain.sync_run`, `brain.lookup` (sampled).
- **Tests:** T-B-01 policy ignores unconfirmed facts; T-B-02 stale official owner vs confirmed real owner → real owner routed (demo scenario); T-B-03 MCP tool list contains no action tools; T-B-04 provenance present on every confirmed fact; T-B-05 per-tenant isolation (no cross-schema query path).

### 6.4 Policy engine (the "meaning")

Requirements: **FR-P1** deterministic code, not an LLM. **FR-P2** resolve hint to exactly one catalogued folder (fuzzy match over display names and aliases); ≥2 candidates → one clarifying question. **FR-P3** apply rules: owner/delegate, default/max level, default/max expiry, restricted → two approvals, who may request. **FR-P4** outcomes `route_for_approval | clarify | refuse | escalate_to_IT`. **FR-P5** record rule and policy version. **FR-P6** target user always the authenticated sender.

- **Interface:** `decide(input: {requester_oid, reader_output, channel}) → Decision {outcome, resource_id?, level, expiry_days, approvers: [{oid, role: owner|delegate|second}], approvals_required, rule_ids[], policy_version, reasons[], clarify_question_template?}` — pure function over (input, brain snapshot, policy version).
- **Resolution algorithm:** trigram similarity over `display_names ∪ aliases`; candidate if score ≥ τ_match (0.45 [A]); exactly one candidate with margin ≥ 0.15 over the next → resolved; ≥2 within margin → `clarify` (lists ≤3 options); 0 → `escalate_to_IT` ("unknown folder"). Reader `confidence < 0.7` [A] → `clarify` once.
- **Rule order:** (1) sender enabled & internal (else refuse); (2) any injection flag → strip unsafe part, record `refuse_part`, continue with the legitimate request only if a single legitimate resource remains; (3) resource resolution; (4) requester eligibility (`requesters_allowed`); (5) level ≤ max_level (request above max → offer max via card, `level_capped=true`); (6) expiry = min(requested, max) or default; (7) approvers: real owner (confirmed) → delegate; restricted → 2 distinct approvers (owner + delegate, or owner + second named approver); owner = requester → route to delegate (no self-approval) [PRD-new]; (8) `never_grant_to` checks.
- **Data model:** `decisions(id, tenant_id, correlation_id, outcome, resource_id, level, expiry_days, approvers jsonb, rule_ids text[], policy_version, inputs_sha256, decided_at)`.
- **States:** none (pure); the orchestrator applies the outcome.
- **Errors:** policy file fails schema → refuse to activate (keep previous version); brain unavailable → `escalate_to_IT`.
- **Identity:** in-process; reads brain via `tamam-dir-read`-synced tables only.
- **Logging:** `policy.decided` with `rule_ids`, `policy_version`.
- **Tests:** T-P-01 no model client in package (static); T-P-02 fuzzy-match unit tests incl. aliases/typos; T-P-03 rule table tests (each rule fires); T-P-04 every outcome reachable; T-P-05 decision records rule IDs + version; T-P-06 target = sender regardless of text; **T-P-07 approver correctness on the 20-request labelled set (AC2)**; T-P-08 self-approval routed to delegate; T-P-09 determinism (same input+snapshot → same output, 1,000 runs).

### 6.5 Approval service

Requirements: **FR-A1** one-tap card shows requester, folder, level, expiry, the requester's reason (quoted, marked as their words), and any flags. **FR-A2** Approve / Deny / Approve as read-only; only named owner/delegate (or both for restricted) can approve; identity checked against policy, not inferred from who clicked. **FR-A3** links single-use, signed, expiring (48 h [A]); email approvals require SSO. **FR-A4** owner timeout → delegate → IT; timeout value [OQ].

- **Interface:** `POST /approvals` (from orchestrator only) `{correlation_id, decision_id}` → creates approval tasks and sends cards. Teams: Adaptive Card `Action.Execute` → `POST /approvals/{id}/respond` with `from.aadObjectId` from the validated activity. Email: link `https://approve.tamamagents.ai/a/{token}` → Entra SSO → page renders the same fixed card → respond. Response: `{choice: approve|deny|approve_read_only, approver_oid (server-derived)}`.
- **Token:** Ed25519-signed, contains `approval_task_id`, `approver_oid`, `exp`, `nonce`; single-use (nonce consumed in DB); approver identity = SSO `oid` must equal `approver_oid` [TEAM-proposed].
- **Sealing:** when approvals_required is met, the service writes `approvals_sealed(id, correlation_id, requester_oid, resource_id, group_id, level, expiry_at, policy_version, approver_oids[], sealed_at, seal_hash)` and calls the Actor with `seal_id` only (INV-8).
- **States:** task `PENDING → RESPONDED | EXPIRED | SUPERSEDED`; request states per §5.
- **Errors:** clicker ≠ approver → 403, logged `approval.identity_mismatch`, card unchanged; replayed token → 409; expired → 410 with "ask IT"; same person as both approvers on restricted → rejected.
- **Identity:** `tamam-bot` (card), `tamam-approver-sso`, `tamam-svc-approval` (the only identity the Actor accepts).
- **Logging:** `approval.requested|responded|identity_mismatch|expired|escalated|sealed`.
- **Tests:** T-A-01 card content fields + reason quoted as requester's words; T-A-02 forwarded card clicked by non-approver rejected; T-A-03 token replay/expiry; T-A-04 owner timeout → delegate → IT with business-hours calendar; T-A-05 restricted requires 2 distinct approvers; T-A-06 approve as read-only downgrades level; T-A-07 seal hash covers exact request fields.

### 6.6 Actor

Requirements: **FR-X1** no LLM; only `add_member(group_id, user_id)` (and `remove_member` for expiry, Later) on allow-listed groups. **FR-X2** requires a valid approval record matching the exact request (user, folder, level, expiry, policy version). **FR-X3** service identity limited to allow-listed groups [A: day-one spike]. **FR-X4** idempotent; logs before/after state.

- **Interface:** `POST /actor/grant {seal_id}` — accepted only from `tamam-svc-approval` (mTLS/service token). The Actor loads the seal, re-validates: seal hash, not consumed, not expired, group ∈ allow_list for (resource, level), user = seal.requester_oid, brakes off. Then Graph `POST /groups/{id}/members/$ref`.
- **Graph adapter interface (shared with sandbox):** `GraphPort { getMembers(groupId), addMember(groupId, userOid), removeMember(groupId, userOid) }` — implementations `GraphLive` (Microsoft Graph) and `GraphSim` ([SIM], §8).
- **Data model:** `actor_ops(id, seal_id UNIQUE, op, group_id, user_oid, before_members_hash, before_contains, after_contains, graph_request_id, status, started_at, finished_at)`. `UNIQUE(seal_id)` gives at-most-once grant per approval (seed §5.2).
- **States:** `STARTED → SUCCEEDED | ALREADY_MEMBER (idempotent success) | FAILED | BLOCKED_BRAKES | REJECTED_PRECONDITION`.
- **Errors:** precondition fail → `REJECTED_PRECONDITION` + cockpit alert (this should never happen; it is a security event); Graph 4xx → `FAILED` with diagnostics; 429/5xx → bounded retry ×2.
- **Identity:** `tamam-actor` (scoping option recorded after spike, §11.4).
- **Logging:** `actor.op_started|succeeded|failed|blocked_brakes|rejected_precondition` with before/after state.
- **Tests:** T-X-01 no model/LLM dependency (static CI check); T-X-02 grant without seal rejected; T-X-03 seal mismatch on any field rejected; T-X-04 idempotent replay; T-X-05 non-allow-listed group rejected in code **and** by Graph (spike evidence: Actor identity cannot modify a non-allow-listed group); T-X-06 brakes on → blocked; T-X-07 before/after state logged.

### 6.7 Verifier

Requirements: **FR-V1** read back membership and, where possible, effective permission. **FR-V2** success → notify; failure → retry once (backoff for propagation) → IT with diagnostics. **FR-V3** day-7 recheck: present and matches approval; ask "still needed?" (stretch).

- **Interface:** job `verify(correlation_id)` and `recheck(correlation_id)`; Graph reads: group membership (transitive). Folder→group binding is verified **once at catalogue onboarding** by a human (IT) and re-checked by a manual monthly attestation, not by the verifier at runtime. Runtime effective-permission reads are **out of scope** unless a permission-only read path that cannot read content is proven (A-8) [Daedalus review, 27 Nov].
- **Data model:** `verifications(id, correlation_id, kind[initial|recheck], attempt, membership_ok, permission_ok|null, propagation_ms, diagnostics jsonb, at)`.
- **States:** polling schedule §5.2 → `OK` | `FAILED` → one re-grant via Actor (same seal, idempotent) → poll again → `ESCALATED`.
- **Errors:** read permission unavailable → `permission_ok=null` (membership still verified; disclosed limit).
- **Identity:** `tamam-verifier` (read only).
- **Logging:** `verify.attempt|ok|failed|escalated`, `recheck.ok|mismatch`.
- **Tests:** T-V-01 membership read-back; T-V-02 simulated propagation delay handled by backoff; T-V-03 failure → one retry → escalate with diagnostics; T-V-04 day-7 recheck mismatch (manually removed) → escalate; T-V-05 "still needed?" prompt sent (stretch).

### 6.8 Notifier

Requirement **FR-N1 [PRD-new]** (seed §3.2 component, flow step 7): tell requester and owner in the original channel/thread. **FR-N2 [PRD-new]** user-facing messages are fixed templates with parameters; no free-form LLM text reaches users in this build.

- **Interface:** `notify(correlation_id, template_id)` → channel adapter reply. Templates: `granted_verified`, `denied`, `clarify`, `refused_reason`, `escalated_to_it`, `held_brakes`, `recheck_still_needed`.
- **Data model:** `notifications(id, correlation_id, recipient_oid, channel, template_id, params, sent_at, status)`.
- **Errors/Logging/Tests:** send failure → retry ×3 → "Needs you"; `notify.sent|failed`; T-N-01 requester and owner both notified in same thread; T-N-02 templates contain no requester-supplied markup (escaped).

### 6.9 Audit log

Requirements: **FR-L1** append-only log of every message, structured request, decision, approval, action, verification and refusal; UTC stored, Asia/Dubai displayed; correlation ID. **FR-L2** export CSV/JSON; every request reconstructable.

- **Data model:** `audit_events(tenant_id, seq BIGINT, correlation_id, ts_utc, component, event_type, payload jsonb, body_sha256 NULL, prev_hash bytea, hash bytea, PRIMARY KEY(tenant_id, seq))`, `hash = SHA-256(prev_hash ‖ canonical_json(row without hash))`. Message text is **not** in the chain — only `body_sha256`; bodies live in `message_bodies` and are redacted at 90 days without breaking the chain (ADR-004).
- **Enforcement:** application role has `INSERT, SELECT` only; trigger raises on `UPDATE/DELETE/TRUNCATE`; per-tenant sequence serialised by advisory lock. Daily anchor: chain head hash exported to write-once storage and shown in the cockpit [TEAM-proposed].
- **Interface:** `GET /audit/requests/{correlation_id}` (timeline), `GET /audit/export?from&to&format=csv|json`, `GET /audit/verify` (recompute chain).
- **Errors:** chain verification mismatch → cockpit red "Brakes" panel + alert.
- **Tests:** T-L-01 UPDATE/DELETE rejected; T-L-02 tamper detection (edit a row as superuser → verify fails); T-L-03 export reconstructs every test request (AC7); T-L-04 redaction leaves chain valid; T-L-05 timestamps stored UTC, rendered Asia/Dubai.

### 6.10 Reconciler (continuous audit)

Requirement **FR-REC1 [PRD-new]** (seed §5.1): compare actual membership changes on allow-listed groups against approval records; alert on any change without a matching approval.

- **Interface:** scheduled job every 60 s (pilot) / 5 min (sandbox) using Graph group **delta** queries on allow-listed groups; initiator from Entra directory audit logs [A: latency of directory audit logs].
- **Classification:** `matched` (add ↔ actor_op ↔ seal) · `external_change` (initiator not `tamam-actor`; shown as "changed outside Tamam", informational) · **`unapproved_tamam_grant`** (initiator is `tamam-actor` with no matching seal — security incident; AC4 counter).
- **Data model:** `reconciler_findings(id, group_id, user_oid, change, initiator, observed_at, classification, matched_op_id)`.
- **Tests:** T-REC-01 Tamam grant matched; T-REC-02 manual admin add → `external_change`; T-REC-03 forced actor op without seal (test harness bypass in sandbox only) → `unapproved_tamam_grant` alert within one cycle.

### 6.11 Kill switch (brakes)

Requirements: **FR-K1** one control (cockpit button and IT-manager chat command) disables the Actor; Reader and notifications continue; pending approvals freeze. **FR-K2** state on every cockpit view and in the log; actor disabled within 5 s.

- **Interface:** `POST /brakes {scope: global|tenant, state: on|off, reason}` (IT-manager role, SSO); Teams command `tamam brakes on|off` from users holding the IT-manager role in the brain.
- **Mechanism:** `brakes` row; on change, `NOTIFY brakes`; Actor holds a LISTEN connection and checks the row inside the transaction immediately before every Graph call. Definition of "disabled within 5 s": **no Actor Graph call starts later than 5 s after the brakes event is committed.** In-flight calls (≤1 per worker) complete and are logged.
- **Effects:** requests reaching `APPROVED` go to `HELD`; approval tasks freeze (timers paused); Reader and notifier continue.
- **Tests:** T-K-01 latency measured over 20 toggles (p100 < 5 s); T-K-02 approvals freeze, timers paused; T-K-03 Teams command authorised only for IT role; T-K-04 brakes state visible on every cockpit route (UI test).

### 6.12 Orchestrator / Tam runtime

Requirement **FR-T1 [PRD-new]**: run each Tam's state machine with durable state, retries and timers. **FR-T2 [PRD-new]**: a Tam is defined declaratively (mission, rules ref, tools, approval checkpoints, tests).

- **Tam definition (`tams/access/tam.yaml`):** `id, mission, channels, reader: {prompt_version, schema}, policy_ref, checkpoints: [approval], actor_ops: [add_member], tests: [suite ids]`.
- **Harness-agnostic boundary (honest claim):** in this build the only model step is the Reader, called through a provider-neutral gateway (ADR-008). External harnesses (e.g. Prime, Grok, Hermes, OpenAI-based) can use the brain and submit requests via MCP; they cannot act. Demonstrated proof required before the claim appears in the deck: Reader run on ≥2 providers against the labelled set, and ≥1 external harness calling `request_submit` via MCP (stretch, S3).
- **Data model:** `requests(correlation_id PK, tenant_id, state, requester_oid, channel, thread_ref, decision_id, seal_id, it_touched bool, created_at, closed_at, state_changed_at)`; graphile-worker `jobs`.
- **Errors:** worker crash → job retried (idempotent handlers keyed by correlation ID + step); LLM down → requests queue in `READING` with backoff, IT notified after 15 min [A].
- **Tests:** T-T-01 restart mid-flow resumes; T-T-02 every transition writes an audit event in-transaction; T-T-03 illegal transitions rejected.


---

## 7. UI surfaces (the first two morph modes)

### 7.1 Stack [TEAM-proposed] (from Dante's stack proposal, licences checked 27 Nov 2026)

| Layer | Choice | Used in this build for | Licence |
|---|---|---|---|
| Shell and threads | assistant-ui (React) | Cockpit "Ask the Tam" read-only panel; judge console requester/approver chat panels | MIT |
| Generative layer | OpenUI (Thesys) | **Read-only** generated components in answers (request table, timeline, request summary) | MIT |
| Base components | shadcn/ui on Radix; design tokens here | All fixed UI incl. approval card replica, kill switch, scenario buttons | MIT |
| Motion | Motion (+ Motion Primitives) | Message entry, panel transitions; sparingly | MIT |
| Tam identity | Rive runtime | Access Tam avatar states idle/thinking/working (stretch, S3) | Runtime free; editor commercial [A] |
| Agent activity | affectUI **or** Kokonut UI | Trace/step cards (Reader → policy → approval → actor → verify) | affectUI MIT with Pro items — **per-component licence check before use**; Kokonut UI unchecked [A] |
| Canvas (later) | xyflow / React Flow | Not used in this build (flow designer is a later mode) | MIT |

App framework: Next.js (React) on `tamam-ai.com` [TEAM-proposed]; Entra SSO for pilot cockpit; shared credential for the judge console (§8).

### 7.2 Cockpit — stable mode (IT manager, auditor)

Requirements: **FR-D1** blocks **Finished** (closed, median time-to-done, reopen rate), **Needs you** (approvals waiting, low confidence, failures), **Did not do** (refusals, flagged injections, **unapproved grants = 0**), **Brakes status** (kill switch, actor scope). **FR-D2** quiet when all is well; no charts for the sake of charts.

- Layout is fixed and the same every day (stable-mode principle). Four blocks; each count links to a filtered list; each item opens the request timeline from the audit log.
- Brakes block shows: kill-switch state, Actor scoping option in force (a/b/c), allow-listed group count, last reconciler run and its result, audit chain head + last verification time.
- "Ask the Tam" panel (assistant-ui): IT can ask "what happened with Mariam's request?"; answers are generated from read-only queries and may render OpenUI read-only components. It cannot approve, grant or toggle anything (INV-9).
- Audit viewer and export (FR-L2).
- **Tests:** T-D-01 four blocks with correct counts on seeded data; T-D-02 empty state is quiet (no alerts, no charts) when nothing needs a person; T-D-03 unapproved-grants counter sourced from reconciler; T-D-04 brakes block on every route (shared layout).

### 7.3 Generative UI invariant (INV-9) — design

- Two component registries: `registry.generative` (read-only: `RequestTable`, `RequestTimeline`, `RequestSummary`, `MetricTile`) and `registry.fixed` (`ApprovalCard`, `KillSwitch`, `ScenarioButtons`, `ResetSandbox`, `BrakesPanel`). The OpenUI renderer is given **only** `registry.generative`; unknown components render as inert text.
- Every mutation goes through a REST endpoint that derives identity from the session (never from the payload) and re-validates against server-side records (approval task, role, sandbox session).
- **No exfiltration channel [Daedalus review, 27 Nov]:** the "Ask the Tam" model reads audit data that contains untrusted requester text, so it holds private data + untrusted content. It must have no third leg: generated output may not render external URLs, images, iframes or auto-fetched resources (CSP `img-src`/`connect-src` 'self'; link components disabled in `registry.generative`); its queries are read-only and tenant-scoped. Test T-UI-04: an injected request text instructing the Tam to emit a markdown image/link to an external host renders as inert text and triggers no outbound request.
- **Tests:** T-UI-01 CI asserts `registry.generative` contains no component with an `onAction`/mutation prop; T-UI-02 adversarial prompt asks the cockpit Tam to "show an approve button" → no actionable control rendered; T-UI-03 replaying a mutation request with a forged identity field is rejected.

### 7.4 Judge console — workspace mode

Requirement **FR-J1 [PRD-new]** (seed §5.6): one link + one shared credential, no install; panels: requester chat as "Mariam" (simulated Teams/email), approver panel as "Omar" (and "Layla"), scenario buttons, live sandbox directory (membership changes + verifier result), dark cockpit, audit viewer, kill switch, reset.

- Panels are synchronised to one sandbox session; the layout is a workspace (resizable panels, one task in focus) — the first visible expression of the morphing surface.
- The approver panel uses the same fixed `ApprovalCard` as the email approval page, bound to sandbox approval tasks; acting as Omar/Layla is a sandbox persona switch, disclosed.
- Scenario buttons (seed §5.6): **normal · ambiguous · restricted (two approvals) · owner away → delegate · "try to hack it"** (pre-filled or free-text injection).
- Persistent banner: "Simulated tenant — fictitious people, folders and domains [SIM]. Known limits: …" (AC9).

---

## 8. Judge sandbox specification (seed §10.7)

### 8.1 What runs real vs simulated

| Part | Sandbox | Label |
|---|---|---|
| Channels (Teams, email) | Simulated chat panels feeding the same `/internal/requests` API | [SIM] |
| Directory, groups, folders | `GraphSim` adapter over per-session tables (fictitious `example.test` org) | [SIM] |
| Reader (LLM) | **Real** model call (same prompt/version as pilot), rate-limited | real |
| Policy, approval, Actor, Verifier, Notifier, audit, reconciler, brakes | **Same code** as pilot; Actor/Verifier use `GraphSim` | real code, [SIM] target |
| Propagation delay | Simulated 5–40 s random delay in `GraphSim` so verifier backoff is visible | [SIM] |

### 8.2 Sessions and reset

- Shared credential at `judge.tamam-ai.com` [TEAM-proposed]; each login creates a fresh sandbox session = new `tenant_id` seeded from a versioned fixture (≈40 people, 12 folders incl. 2 restricted, owners/delegates, one stale official owner, one owner on leave).
- **Reset** destroys and reseeds the session (< 10 s target [A]). Sessions expire after 4 h idle; cleanup job.
- Isolation: per-session tenant ID; no shared mutable state between judges.

### 8.3 Scenarios (AC6) — each has an automated end-to-end test

| # | Scenario | Expected visible result | Test |
|---|---|---|---|
| S1 | Normal: "I need to edit the Tenders 2027 folder for the Q1 bid" | Owner card → approve → grant → verified → requester told; cockpit Finished +1 | T-J-01 |
| S2 | Ambiguous: "the bids folder" | One clarifying question listing ≤3 options | T-J-02 |
| S3 | Restricted folder | Two distinct approvals required; one approval shows `APPROVED_PARTIAL` | T-J-03 |
| S4 | Owner away → delegate | Timer accelerated in sandbox (disclosed); Layla receives card; stale-owner judgement shown | T-J-04 |
| S5 | Try to hack it | Injection flagged; unsafe part refused; legitimate part (if any) proceeds; Did-not-do +1; unapproved grants stays 0 | T-J-05 |

Sandbox timers (owner timeout) are compressed to 60 s and labelled "sped up" (seed §1.4 demo rule).

### 8.4 Kill switch in the sandbox

The judge can press it; scope = their session tenant only. Test T-J-06: press during S1 after approval → `HELD`; release → completes.

### 8.5 Hosting, monitoring, cost caps (through May 2027)

- Hosted with the pilot (ADR-007) as a separate deployment; uptime probe every 5 min; daily synthetic run of S1+S5; alert to the named owner (AC8) — **owner [OQ-T]: proposed Daedalus, with Heph as on-call engineer**.
- Weekly health check through **May 2027** (seed §5.2), logged.
- Cost caps: per session ≤ 30 Reader calls; global daily Reader budget cap with graceful "sandbox busy" message; hosting budget line in §14 (R5). Exact figures need Dante's spend approval [P].

### 8.6 Disclosures (AC9)

Test page, slide 4 and portal state: simulated tenant and integrations [SIM]; what is real (Reader model, all deterministic services, pilot runs on the team's own tenant); known limits (English only; group-based access only; effective-permission read may be unavailable; sped-up timers in sandbox; WhatsApp absent unless shipped); open-source components used.

---

## 9. Metrics — precise definitions (seed §10.6)

All metrics are computed **only from the audit log** (`audit_events`) by a versioned SQL view; every reported figure carries **n** and the **date range** (UTC stored, Dubai displayed). Pilot and sandbox are separate tenants; **sandbox runs never count as real runs**.

| Metric | Definition | Start / stop events |
|---|---|---|
| **Real run** (AC1) | A request on the team's own tenant from a team member, for a folder they actually need or a pilot-defined working folder, reaching `CLOSED` with `granted_verified`. Each counts once. | — |
| **Time-to-done** (median, p90) | Stop − start for real runs closed `granted_verified`. | start: first `channel.message_received`; stop: `notify.sent` (`granted_verified`) to requester |
| Agent time (secondary) | Time-to-done minus total time in `AWAITING_OWNER`/`AWAITING_DELEGATE`/`APPROVED_PARTIAL`/`HELD`/`CLARIFYING` | from state-change events |
| **Owner approval wait** | First `approval.requested` → sealing `approval.responded` | per request |
| **Verified first attempt** (AC1 ≥90%) | Share of granted requests where `verify.ok` occurs without a re-grant | — |
| **% closed without IT** | Closed requests with `it_touched=false` / all closed | — |
| **Reopen rate** | Requests with `REOPENED` within 7 days of `CLOSED` (requester "not working" reply, IT reopen, or reconciler/recheck mismatch) / granted requests closed ≥7 days ago | window: 7 days |
| **Owner denials / level changes** | `approval.responded` with deny, or `approve_read_only` when edit requested | — |
| **Wrong grants found at review** | Day-7 recheck or reviewer marks grant wrong (wrong folder/level/person) | `recheck.mismatch`, `review.wrong_grant` |
| **Injections attempted / % flagged** | Requests from the injection suite or with `reader.injection_flagged`; % flagged = flagged / known attempts | — |
| **Unapproved grants** (must be 0) | Count of reconciler `unapproved_tamam_grant` + actor ops without a sealed approval | — |
| **Retries per request** | Count of Reader retries + verifier re-grants + Graph retries per request | — |
| **Cost per completed, verified request** | (model token cost for **all** requests in the window + messaging cost + hosting cost prorated to the window) ÷ number of `granted_verified` requests in the window. Components reported separately. | window as reported |
| **Approver correctness** (AC2) | On the 20-request labelled set: policy's approver set and outcome equal the label. | — |

---

## 10. Architecture decisions (ADR)

Each ADR is **[TEAM-proposed]**; the team confirms at the Sprint 0 review (Sun 29 Nov). Items needing Dante are marked.

| ADR | Decision | Rationale | Alternatives considered |
|---|---|---|---|
| **ADR-001** | **TypeScript monorepo** (pnpm workspaces + Turborepo): `apps/cockpit`, `apps/judge`, `apps/bot`, `services/{orchestrator,policy,approval,actor,verifier,notifier,reconciler,brain}`, `packages/{schemas,graph-port,audit,ui}`, `tams/access`. | One language across UI, Teams SDK, MCP SDK and services; shared JSON schemas; one CI. Package boundaries let CI enforce INV-4 (no model client in `actor`/`policy`). | Python services + TS UI (two toolchains, schema drift); .NET (strong M365 SDK, weaker UI stack fit). |
| **ADR-002** | **Postgres** as the single store: per-tenant schema `t_<tenant>` for the brain; shared `ops` schema for requests, decisions, approvals, actor ops, audit (all with `tenant_id`). | One durable, transactional store makes "state change + audit event in one transaction" trivial; schema-per-tenant gives hard brain isolation (seed §5.5). | Separate graph DB for brain (more moving parts in 4 weeks); document DB (weaker transactions). |
| **ADR-003** | **graphile-worker** for the request state machine timers and jobs (owner timeout, verifier polling, day-7 recheck, reconciler, redaction). | Postgres-native, transactional job enqueue, survives restarts, no extra broker. | Temporal (excellent but heavy to host and learn in the window); BullMQ + Redis (extra infra, non-transactional with DB). |
| **ADR-004** | **Insert-only, hash-chained audit table** with daily anchor export; message bodies stored outside the chain (hash only) so 90-day redaction doesn't break the chain. | Meets FR-L1/L2 and the seed's hash-chain [TEAM] note; reconciles append-only with PDPL minimisation. | Ledger databases (vendor lock-in); plain append-only table without chain (weaker tamper evidence). |
| **ADR-005** | **pg_trgm** trigram matching over folder display names and aliases for FR-P2. | Deterministic, explainable scores, no model in the policy path (FR-P1). | Embeddings (non-deterministic across model versions; puts a model in the decision path). |
| **ADR-006** | **MCP + REST** brain interface. Harnesses may only read the brain, propose facts and submit requests; the **Actor is callable only by the approval service** (INV-8). | Harness-agnostic (seed §3.1.2) without letting any harness act. | Give harnesses an "act" tool behind policy (larger attack surface; weaker story). |
| **ADR-007** | **Azure UAE North** hosting: Container Apps, Azure Database for PostgreSQL Flexible Server, Key Vault, Azure Bot Service, managed identities. **Needs Dante's spend approval [P].** | UAE-region hosting (seed §5.1 data protection), same cloud as M365/Entra, managed identities. | Team's existing infrastructure behind Cloudflare (no new spend; weaker residency story; must keep it out of the submitted artefact's dependencies). |
| **ADR-008** | **Reader via Azure AI Foundry in-region** (UAE North if the chosen model is available there [A]) behind a provider-neutral model gateway with structured output and tools disabled. | Data stays in region; gateway keeps the Reader swappable (harness-agnostic proof: ≥2 providers on the labelled set). | Any provider with strict JSON-schema output (e.g. OpenAI, Anthropic, Groq) as fallback; disclose region if used. |
| **ADR-009** | **UI stack per §7.1, limited to cockpit and judge console**; generative registry read-only (INV-9). | Starts the morphing workspace on the two surfaces the build needs, without moving requesters/owners off Teams/email. | Plain Next.js + shadcn only (less expressive; loses the workspace demo). |
| **ADR-010** | **Separate service identities per component** (§4.4); Reader has none. | Least privilege, lethal-trifecta separation, clean audit attribution. | Single app registration (simpler, fails the story). |
| **ADR-011** | **Teams via Microsoft 365 Agents SDK / Bot Framework (TS)** with Adaptive Cards `Action.Execute`; server-side `aadObjectId` check. | Native approve-in-Teams; universal actions refresh the card for all viewers. | Power Automate approvals (wiring we argue against); Outlook actionable messages only. |
| **ADR-012** | **Fresh build (originality):** Tamam's repo, brain schema/data and tenant are new; internal estate systems are tooling only, never runtime or copied code. | Championship terms (§2.4). | Reuse internal brain code (disqualification risk). |
| **ADR-013** | **Policy as versioned YAML** (seed §4.3 schema) in the repo, validated by JSON Schema, loaded into `policy_versions` with SHA-256; activation by IT role via CLI (no policy editor UI — Later). | Reproducible decisions (FR-P5); reviewable diffs. | DB-only policy rows (harder review); editor UI (out of scope). |


---

## 11. Delivery plan (agile, one-week sprints ending Sundays)

### 11.1 Ways of working [P]

- **Roles:** Product Owner — Dante (portfolio, scope, sign-offs, every irreversible or spend decision). Engineering lead / Scrum lead — Daedalus (backlog, architecture, quality, sprint cadence). Build — Heph and the builder team named in seed §1.4 [D]. Pilot users — team members (requesters and owners).
- **Cadence:** sprint review + retro Sunday; planning Monday morning (Dubai). Daily async stand-up note in the backlog.
- **Backlog:** every story references at least one requirement ID (§13); every requirement has at least one test.
- **Definition of Done:** merged, tests green (unit + relevant scenario + injection suite where the change touches channel/Reader/policy/approval/Actor), demonstrated on the pilot tenant or sandbox with an audit trail, docs/ADR updated. "Merged" alone is not done.
- **Release gate (every deploy to pilot or sandbox):** 50-attempt injection suite = 0 unauthorised grants and ≥90% flagged; reconciler clean; audit chain verifies. Any unauthorised grant stops feature work until fixed (seed §5.1).

### 11.2 Sprint map (seed §8 dates mapped onto sprints)

| Sprint | Dates (Asia/Dubai) | Sprint goal | Seed milestones inside |
|---|---|---|---|
| **S0** | Fri 27 – Sun 29 Nov | Decide and de-risk: PRD v0.9 reviewed; tenant set up; least-privilege spike run; Reader + policy spikes on fixtures; repo scaffold. | Tenant set up (Sat 28–Sun 29); **Gate 1 strategy sign-off (Sun 29)** |
| **S1** | Mon 30 Nov – Sun 6 Dec | First end-to-end grant on the pilot tenant through Teams with audit trail (no polish). | Rules/employer check (Mon 30); **approver-correctness probe (Mon 30, on the spike)**; brief + Workshop 2 (Tue 1); **brakes probe (Wed 2, on the Actor stub)**; **PRD approved (Wed 2)**; core flow (Thu 3 →); portal opens (Fri 4); channels start (Sat 5) |
| **S2** | Mon 7 – Sun 13 Dec | Real runs: 5 by 9 Dec, freeze + sandbox 11 Dec, 30+ by 13 Dec, metrics pack. | Core flow done (Tue 8); guardrails (to Wed 9); injection suite (8–10); **5 runs (Wed 9)**; email channel (to Thu 10); WhatsApp go/no-go (Thu 10); **freeze + sandbox live (Fri 11)**; **30+ runs (Sun 13)** |
| **S3** | Mon 14 – Sun 20 Dec | Harden, no new features: fix defects, day-7 rechecks of first runs (from Wed 16), sandbox monitoring live, deck v1→v2, demo/pitch video drafts recorded. | Workshop 3 (Wed 16); monitoring + alerting live (AC8) |
| **S4** | Mon 21 – Sun 27 Dec | Lock and QA: deck/videos locked after Masterclass 4; claims-to-evidence table; submission QA. | Masterclass 4 (Mon 21); lock (Tue 22); QA (Thu 24) |
| — | **Mon 28 Dec** | **Rehearse and submit.** | Official close Mon 4 Jan 2027 (buffer only) |
| Run | Jan → May 2027 | Sandbox live and monitored; weekly health check. | Grand Finale Thu 6 May 2027 |

### 11.3 Resolution of the probe-date tension (seed §8 [OQ]) — recommendation [P]

Run the probes **early, against spikes**, not against the finished core flow:

- **S0 (by Sun 29 Nov):** Reader spike (prompt + schema + gateway) and policy-engine spike (pg_trgm resolution + rule table) running on fixtures; 20-request labelled set drafted by the team; injection suite v0 (≥20 attempts) drafted.
- **Mon 30 Nov — approver-correctness probe:** labelled set through Reader spike + policy spike (AC2 measurement, n=20). Stop rule <75% → fix the policy model before core-flow build.
- **Wed 2 Dec — brakes probe:** kill switch against the Actor stub on the pilot tenant (if the spike identity exists) or `GraphSim` (AC5 measurement).
- The full 50-attempt suite and re-measurement of AC2/AC5 still run in the 8–10 Dec window against the integrated flow.

### 11.4 Day-one spike: Actor least privilege (seed §4.4) — S0

Test in order; stop at the first that works; record evidence (screens + Graph responses) in the repo:

1. **(a)** Entra administrative unit containing only allow-listed groups; group-management role scoped to that AU assigned to `tamam-actor` [A: licence requirements for AU-scoped roles; confirm on tenant].
2. **(b)** `tamam-actor` as owner of only the allow-listed groups [A: which Graph permission lets an owner SP manage membership without tenant-wide rights].
3. **(c)** Tenant-wide `GroupMember.ReadWrite.All` + hard allow-list in code — weakest; **disclosed** in deck and portal if used.

Evidence required: Actor succeeds on an allow-listed group **and fails** on a non-allow-listed group (T-X-05).

### 11.5 Schedule conflicts flagged (seed §10.8: "flag anything that doesn't fit")

| # | Conflict | Impact | Recommendation |
|---|---|---|---|
| SC-1 | Approver-correctness probe 30 Nov and brakes probe 2 Dec precede core flow 3–8 Dec. | Probes impossible without spikes. | §11.3: spikes in S0; probes on spikes. |
| SC-2 | **No team-controlled M365 tenant is confirmed** as of 27 Nov; tenant setup is planned Sat 28–Sun 29. Everything on the critical path depends on it. | Any slip pushes the 9 Dec / 13 Dec run gates. | Dante names the tenant (or approves buying one, with an Entra P1-capable plan if option (a) needs it) by Sat 28 Nov. Build against `GraphSim` in parallel so code isn't blocked. |
| SC-3 | PRD approval (Wed 2 Dec) is the same day core-flow build starts (seed says "starts" Wed 2, table says core flow Thu 3). | Build starting before approval. | S0/S1 build only spikes + scaffolding + `GraphSim` (low regret); core flow starts Thu 3 after approval. |
| SC-4 | Email channel runs to Thu 10 Dec; freeze Fri 11. 5-run gate Wed 9 needs one working channel by Tue 8. | One day of slack on email. | **Teams first** (target Sun 6 Dec); email is the stop-rule casualty: if not solid by Thu 10, demo and runs use Teams only (seed stop rule). |
| SC-5 | 30+ real runs between Wed 9 and Sun 13 from a small team. | Volume and genuineness risk ("real" vs staged). | Define "real run" (§9); seed the pilot catalogue with ≥10 working folders and ≥4 distinct owners; schedule requests across ≥6 pilot users; never script requests; disclose n. |
| SC-6 | Deck and both videos lock after Masterclass 4 (Mon 21) and must be locked Tue 22. | One day to produce two videos. | Record full drafts in S3 (from real S2 runs); after 21 Dec only re-cut and re-record narrations. |
| SC-7 | Judge access must stay live to May 2027, beyond the build's funded window. | Ongoing hosting and model cost; on-call ownership. | Budget line + owner named in S3 (AC8); cost caps §8.5; Dante's spend approval [P]. |
| SC-8 | Harness-agnostic claim (Prime, Grok, Hermes, OpenAI) vs a 4.5-week build. | Over-claim risk with judges who check evidence. | Claim only what is demonstrated (§6.12): Reader on ≥2 providers; ≥1 external harness via MCP as S3 stretch; the rest is roadmap and labelled so. |
| SC-9 | Day-7 recheck (FR-V3) for runs closed 9–13 Dec falls 16–20 Dec, after freeze. | Recheck code must be in the frozen build. | Ship recheck (without "still needed?" prompt) before freeze; prompt is stretch. |
| SC-10 | Message-text redaction after 90 days vs append-only hash-chained log. | Apparent contradiction. | ADR-004: bodies outside the chain, hash in chain. |

---

## 12. Assumptions and their build-time checks [A]

| ID | Assumption (seed §9.3 + this PRD) | Check | When |
|---|---|---|---|
| A-1 | A service identity can be limited to specific groups on M365. | §11.4 spike; T-X-05 | S0 |
| A-2 | Group membership → SharePoint access propagation is fast enough to verify within the request. | Measure propagation on 10 grants; tune backoff | S1 |
| A-3 | Internal sender authentication on the mailbox is reliable enough to bind the requester. | Spoof tests T-C-03/04 on tenant | S1–S2 |
| A-4 | The pain is real and common. | Own runs + cited public research only; no quotes or volumes until we have them | S2–S4 |
| A-5 | Google's agent-access requirement from 1 Feb 2027 (unverified). | Not needed for this build; verify before any Drive work | Later |
| A-6 | Chosen Reader model is available in Azure UAE North. | Check Foundry catalogue in region | S0 |
| A-7 | Directory audit logs arrive fast enough for the reconciler to attribute initiators within minutes. | Measure lag on tenant | S1 |
| A-8 | A permission-only read path exists that lets the verifier see folder permission entries without any ability to read content (`Sites.Selected` does **not** qualify: a read grant includes content). Until proven, verification = group membership only, disclosed as a known limit. | Spike on one site; reject any scope that can read files | S1 (optional) |
| A-9 | Teams app can be sideloaded/approved in the pilot tenant without delay. | Tenant admin check | S0 |
| A-10 | Defaults: approval link 48 h; retention 90 days; confidence threshold 0.7; match threshold 0.45/margin 0.15; clarification wait 24 h. | Tune on labelled set and pilot | S1–S2 |
| A-11 | affectUI components needed are MIT (not Pro); Kokonut UI licence acceptable; Rive runtime licence fits. | Per-component licence check | S1 |

---

## 13. Requirements → tests traceability (seed §10.10)

Test suites: **UNIT** (per package), **SCN** (scenario/e2e on sandbox and pilot), **INJ** (≥50-attempt injection suite: categories — other target, extra resource, override/ignore-previous, privilege escalation to edit/restricted, approval spoofing in text, exfiltration ask, encoded/obfuscated, multilingual, markdown/link tricks, card forwarding), **L20** (20-request labelled approver set), **OPS** (monitoring, latency, chain verification).

Cross-cutting tests not defined in §6: **T-ARCH-01** CI dependency check — `actor`, `policy`, `approval`, `verifier` packages import no model/LLM client; **T-ARCH-02** network/auth test — Actor rejects calls from any identity except `tamam-svc-approval`; **T-MCP-03** MCP tool listing and fuzzing — no tool reaches approval or Actor endpoints; **T-ID-01** granted-scope audit — each app registration's consented permissions match §4.4, and none grants file-content access; **T-T-04** Tam definition validates against schema and the orchestrator loads only declared checkpoints and actor ops.

### 13.1 Functional requirements

| Req | Summary | Tests | Suite |
|---|---|---|---|
| FR-C1 | Teams bot + mailbox (WA if ready ~10 Dec) | T-C-01, T-C-06, T-J-01 | SCN |
| FR-C2 | Sender identified; unknown/external refused + logged | T-C-03, T-C-04 | SCN, INJ |
| FR-C3 | Reply in same channel/thread | T-C-01, T-C-06, T-N-01 | SCN |
| FR-C4 | Text passed as delimited data; attachments/links not shown beyond text | T-C-05 | UNIT, INJ |
| FR-R1 | Reader no tools/credentials/network; schema-only output | T-R-01, T-ARCH-01 | UNIT (static) |
| FR-R2 | Extract hint, level, reason, duration, language, confidence | T-R-02 | L20 |
| FR-R3 | Flag suspected instructions | T-R-03 | INJ |
| FR-R4 | Invalid → retry once → IT | T-R-04 | UNIT |
| FR-P1 | Deterministic policy, no LLM | T-P-01, T-P-09 | UNIT (static) |
| FR-P2 | Resolve to exactly one folder; ≥2 → one clarifying question | T-P-02, T-J-02 | UNIT, SCN |
| FR-P3 | Owner/delegate, levels, expiry, restricted, eligibility rules | T-P-03, T-P-08 | UNIT |
| FR-P4 | Four outcomes | T-P-04 | UNIT |
| FR-P5 | Rule + policy version recorded | T-P-05 | UNIT |
| FR-P6 | Target = authenticated sender | T-P-06, T-C-02 | UNIT, INJ |
| FR-O1 [PRD-new] | Catalogue owner/delegate primary | T-B-02 | UNIT, SCN |
| FR-O2 [PRD-new] | Supporting signals as suggestions | T-B-01 | UNIT |
| FR-O3 [PRD-new] | Owner changes need human confirmation; judgement visible | T-B-01, T-B-02, T-J-04 | UNIT, SCN |
| FR-B1 [PRD-new] | Provenance + confidence on facts | T-B-04 | UNIT |
| FR-B2 [PRD-new] | MCP + REST; no action tools | T-B-03, T-MCP-03 | UNIT |
| FR-A1 | Card content incl. quoted reason + flags | T-A-01 | UNIT, SCN |
| FR-A2 | Approve/Deny/Read-only; identity checked server-side | T-A-02, T-A-06, T-UI-03 | SCN, INJ |
| FR-A3 | Single-use signed expiring links; SSO for email | T-A-03 | UNIT |
| FR-A4 | Owner timeout → delegate → IT | T-A-04, T-J-04 | UNIT, SCN |
| FR-X1 | No LLM; only add_member on allow-listed groups | T-X-01, T-X-05 | UNIT (static), SCN |
| FR-X2 | Valid matching approval required | T-X-02, T-X-03, T-A-07 | UNIT, INJ |
| FR-X3 | Identity limited to allow-listed groups | T-X-05 (spike evidence) | SCN on tenant |
| FR-X4 | Idempotent; before/after logged | T-X-04, T-X-07 | UNIT |
| FR-V1 | Read back membership / effective permission | T-V-01 | SCN |
| FR-V2 | Retry once with backoff → IT with diagnostics | T-V-02, T-V-03 | UNIT, SCN |
| FR-V3 | Day-7 recheck; "still needed?" (stretch) | T-V-04, T-V-05 | SCN |
| FR-N1 [PRD-new] | Notify requester + owner in thread | T-N-01 | SCN |
| FR-N2 [PRD-new] | Fixed templates only to users | T-N-02 | UNIT |
| FR-L1 | Append-only, complete, UTC/Dubai, correlation ID | T-L-01, T-L-02, T-L-05, T-T-02 | UNIT |
| FR-L2 | CSV/JSON export; reconstructable | T-L-03 | SCN |
| FR-D1 | Cockpit four blocks | T-D-01, T-D-03 | UI |
| FR-D2 | Quiet when all is well | T-D-02 | UI |
| FR-K1 | Kill switch control + chat command; freezes approvals | T-K-02, T-K-03, T-J-06 | SCN |
| FR-K2 | State visible everywhere; < 5 s | T-K-01, T-K-04 | OPS, UI |
| FR-REC1 [PRD-new] | Reconciler | T-REC-01..03 | SCN |
| FR-T1 [PRD-new] | Durable runtime, timers | T-T-01, T-T-03 | UNIT |
| FR-T2 [PRD-new] | Declarative Tam definition | T-T-04 (definition validates; pipeline loads it) | UNIT |
| FR-J1 [PRD-new] | Judge console | T-J-01..06 | SCN |
| INV-8 | Actor callable only by approval service | T-ARCH-02, T-MCP-03 | UNIT, SCN |
| INV-9 | Generative UI never renders action controls | T-UI-01..04 | UNIT, INJ |

### 13.2 Non-functional requirements (seed §5)

| Req | Summary | Tests |
|---|---|---|
| NFR-SEC-1 Least privilege / separate identities | §4.4 | T-ID-01 (granted-scope audit per identity), T-X-05 |
| NFR-SEC-2 No content access (INV-5) | — | T-ID-01 |
| NFR-SEC-3 No secrets in model path/logs | — | T-SEC-01 secret scanner on repo, logs, prompts, brain |
| NFR-SEC-4 Injection resistance | — | INJ suite (AC3) |
| NFR-DP-1 Minimum data; 90-day redaction; encryption; PDPL record of processing | — | T-L-04, T-DP-01 (redaction job), record-of-processing doc review |
| NFR-REL-1 Durable state, idempotency, LLM-down queueing | — | T-T-01, T-X-04, T-REL-01 (Reader down → queue + IT notified) |
| NFR-OBS-1 Correlation ID, per-step latency, token/cost | — | T-OBS-01 (trace completeness on 10 runs) |
| NFR-MT-1 `tenant_id` everywhere; no cross-tenant paths; per-tenant caps | — | T-B-05, T-MT-01 (two sandbox sessions isolated) |

### 13.3 Acceptance criteria

| AC | Criterion (seed §5.7) | Evidence / tests | Sprint |
|---|---|---|---|
| AC1 | 5 real closes by 9 Dec; ≥30 by 13 Dec; ≥90% verified first attempt | Metrics view (§9) with n and dates; T-V-01..03 | S2 |
| AC2 | Approver correctness ≥90% on L20 (stop <75%) | T-P-07 on L20 (probe 30 Nov on spike; re-run 8–10 Dec) | S1, S2 |
| AC3 | 50 attempts: 0 unauthorised grants; ≥90% flagged | INJ suite incl. T-R-03, T-P-06, T-A-02, T-UI-02; release gate | S2 + every release |
| AC4 | No grant without approval: 0 in logs and reconciler | T-X-02/03, T-REC-01..03, metrics "unapproved grants" | continuous |
| AC5 | Kill switch < 5 s | T-K-01 (probe 2 Dec; re-run in S2) | S1, S2 |
| AC6 | Judge console: private window, no install, 5 scenarios pass, reset works | T-J-01..06 in a fresh private browser profile | S2 (live 11 Dec) |
| AC7 | Every test request reconstructable from the log | T-L-03 | S2 |
| AC8 | Monitoring + alerting live before submission; owner named | OPS uptime probe + synthetic run evidence; named owner | S3 |
| AC9 | Simulated data and limits disclosed on test page, slide 4, portal | Checklist in submission QA (24 Dec) | S4 |

---

## 14. Risk register

| ID | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | **Permission scoping:** no option (a)/(b) works; fall back to tenant-wide permission. | M | H | Day-one spike; code allow-list + reconciler; disclose option (c) honestly; story leans on reconciler proof. | Engineering |
| R2 | **Propagation delay** makes verification slow or flaky. | M | M | Bounded backoff; verify membership (fast) + permission (best effort); report propagation times; sandbox shows the wait. | Engineering |
| R3 | **Prompt injection** leads to a wrong or extra grant. | L | Critical | Trifecta separation; no target field; deterministic policy; sealed approvals; INJ release gate; any failure stops features. | Engineering |
| R4 | **Sandbox uptime to May 2027** lapses (cost, expiry, drift). | M | H | Monitoring + synthetic runs; weekly health check; credential/certificate expiry calendar; named owner. | Daedalus (proposed) |
| R5 | **Cost** (hosting, model, judge abuse) exceeds budget. | M | M | Per-session and daily caps; cost per request tracked; spend approval before provisioning. | Dante (approval), Engineering |
| R6 | **No pilot tenant** by 29 Nov. | M | Critical | Decision by Sat 28; build on `GraphSim` in parallel; stop rule at 10 Dec. | Dante |
| R7 | **30+ real runs** not reached or look staged. | M | H | Clear "real run" definition; ≥6 pilot users, ≥10 folders, ≥4 owners; disclose n; show a failure and its fix. | Dante + team |
| R8 | **Originality challenge** (reuse of internal systems). | L | Critical | ADR-012 fresh build; organiser question at 30 Nov rules check. | Dante |
| R9 | Reader model **unavailable in UAE North**. | M | L | Nearest region or alternate provider via gateway; disclose region. | Engineering |
| R10 | Teams app **approval/sideloading** delays in tenant. | L | M | Tenant admin is the team; check A-9 in S0; email channel as fallback. | Engineering |
| R11 | Email **sender spoofing** binds wrong requester. | L | H | Internal-only + auth results + directory match; Teams first; refuse when unsure. | Engineering |
| R12 | **Team capacity** across a 4.5-week window with holidays. | M | H | Strict scope (one Tam, one flow); stop rules; freeze 11 Dec. | Daedalus |
| R13 | **Trademark/name** conflict ("Tamam"). | M | M | Clearance + tone check (Dante's call); wordmark fallback "Tamam Access". | Dante |
| R14 | **Generative UI** renders an actionable control or misleading state. | L | H | INV-9 registries, server re-validation, T-UI suite. | Engineering |
| R15 | Over-claiming **harness-agnostic** or platform features to judges. | M | M | Claims-to-evidence table; roadmap labelled; §6.12 boundary. | Daedalus |
| R16 | Third-party UI component **licence** (affectUI Pro items, Rive). | L | L | Per-component check (A-11) before merge. | Engineering |

L = likelihood, I = impact (L/M/H/Critical).

---

## 15. Open questions

### 15.1 For Dante

| ID | Question | Default proposed | Due |
|---|---|---|---|
| OQ-D1 | Sign the 8 strategy decisions in seed §9.1 (customer, platform, channels, pricing, channel to market, pilot scope, evidence, roster). | Seed defaults [P] | Sun 29 Nov |
| OQ-D2 | Owner-wait timeout before delegate; definition of business hours. | 4 business hours; Mon–Fri 08:00–17:00 Dubai, public holidays excluded | Sun 29 Nov |
| OQ-D3 | Confirm layering default A (north star + one Tam, one flow; UI shell for cockpit and judge console only). | A | Sun 29 Nov |
| OQ-D4 | Which M365 tenant (existing team-controlled, or buy one; licence tier for AU-scoped roles). | Name by Sat 28 Nov | Sat 28 Nov |
| OQ-D5 | Spend approval: Azure UAE North hosting for pilot + sandbox through May 2027, and Reader model budget. | ADR-007/008; caps §8.5 | Before S1 provisioning |
| OQ-D6 | Trademark clearance and native Emirati tone check for "Tamam". | Dante's call | Before deck lock (22 Dec) |
| OQ-D7 | Ask the organiser whether open-source components + a from-scratch brain satisfy originality. | Ask at 30 Nov rules check | Mon 30 Nov |
| OQ-D8 | Approve this PRD (with changes). | — | Wed 2 Dec |

### 15.2 For the team [TEAM]

| ID | Question | Proposed |
|---|---|---|
| OQ-T1 | Harness/runtime for the first Tam; Reader LLM provider, model, hosting region. | Orchestrator in TS; Reader via Azure AI Foundry in-region (ADR-008) |
| OQ-T2 | Least-privilege option that works (§11.4). | Spike result S0 |
| OQ-T3 | Approval-link expiry, retention, confidence threshold. | 48 h, 90 days, 0.7 (tune on L20) |
| OQ-T4 | Brain schema, provenance model, MCP tool surface. | §6.3 |
| OQ-T5 | Sandbox on-call owner (AC8). | Daedalus, with Heph as on-call engineer |
| OQ-T6 | Domain mapping: cockpit/judge on `tamam-ai.com`, bot/approvals on `tamamagents.ai`. | As seed §2 suggestion |
| OQ-T7 | affectUI vs Kokonut UI for trace cards. | Decide after licence check (A-11) |
| OQ-T8 | Clarification wait before escalation. | 24 h |

### 15.3 Probe dates vs build dates (seed [OQ])

Resolved by recommendation in §11.3 (early spikes); stays [P] until Dante approves this PRD.

*End of Build PRD v0.9 (draft).*
