---
title: "Tamam: Build PRD"
version: "v1.0 DRAFT (supersedes the flow, channels and platform of PRD v0.9; keeps its safety architecture)"
date: "27 Nov 2026 (Asia/Dubai)"
status: "DRAFT, not approved. Approval target Wed 2 Dec 2026 (seed §8)."
owner: "Daedalus (Chief Engineer). Product Owner: Dante"
inputs: "DECISIONS.md D-001..D-012; docs/vision/vision-and-canonical-scenario.md; research/totul/brochure-es.txt; prd/tamam-build-prd-v0.9.md; seed/tamam-platform-seed-v1.md; 01-storyboard.md; 02-epics.md"
---

# Tamam: Build PRD v1.0 DRAFT (new-joiner course loop on Totul Digital)

> **Audience:** engineering. **Build status:** nothing built; real runs logged: 0; no Totul spec yet.
>
> **Labels:** [V] verified · [R] reported · [D] Dante decided · [P] proposed · [A] assumption (each has a check in §12) · [TEAM] build call · [OQ] open question · [ILLUSTRATIVE] example numbers · [SIM] simulated in the judge sandbox. Never upgrade an assumption to a fact. **All Totul API capabilities are [A] until the spec (expected 28 Nov, D-010) is read and a spike confirms them.**
>
> **Data hygiene:** fictitious people and domains only (`example.test`). No client names, hostnames, IPs or employer references. The pilot tenant's real domain never appears in submission material.

## 1. Scope

### 1.1 In scope

One end-to-end loop (D-009), owned by one person with her Tams, on a Totul Digital tenant (D-002), topic default per D-012:

request in inbox → research desk → presentation → email + meeting with the boss → park → resume on approval → design → build → preview → publish to a Totul VPS → automation (week-1 invite, week-3 reminder, completion notification, monthly report) → policy limits → operation (joiners trigger the flow).

Platform pieces it needs: organisational brain; Tam runtime (harness port, one adapter); Totul adapter (real + simulated); safety core (Reader, policy, approval, Actor, Verifier, audit, reconciler, kill switch); workspace shell and seven modes (three THIN, see 02 §0); judge sandbox; observability and metrics.

### 1.2 Out of scope (never)

- Any external effect (send, book, write file, deploy, activate, run step) without a matching sealed approval or a standing approval bound to the exact flow version.
- Acting on instructions found in email, web pages, files, flow chat or completion events.
- Creating, deleting or changing users, mailboxes, licences, passwords or VPS instances.
- Payroll, finance, HR-record or access-rights automation (out of the training domain; refused).
- Using the team's internal agent estate or knowledge graph at runtime (originality rule, PRD v0.9 §2.4 / ADR-012 carried over).
- Microsoft Teams, Microsoft 365, Azure (D-002).
- Client data, client hostnames/IPs, employer material.

### 1.3 Out of scope (later)

Second harness adapter in production; Arabic and other languages; arbitrary code generation in builds; LMS standards (SCORM/xAPI); external recipients without approval; recurring meetings; co-editing; SOC write-back beyond audit forwarding; other flows ("many laps"); WhatsApp or other channels.

### 1.4 Originality and open source

Fresh build: code, brain schema, brain data and tenant. Open-source dependencies under permissive licences are listed in the submission disclosure. The organiser question on originality stays open (OQ-D7 of v0.9, carried as OQ-D6 here).

## 2. Personas

Fictitious design personas (seed §1.2). Never present as real users; no invented quotes.

| Persona | Role | Surfaces | Needs |
|---|---|---|---|
| Noor Haddad (noor@example.test) | Training lead, **loop owner** | All modes | Own the whole loop in a day; approve with one tap; know when it is really done |
| Karim Mansour (karim@example.test) | Head of People Development, **boss** | Email, one-tap approval page | See exactly what he approves (approach, external publish, automation); one tap |
| Yusuf Ali (yusuf@example.test) | **New joiner** | Email, course site | One invite, one reminder at most, a course that works, completion recorded |
| Lina Ortiz (lina@example.test) | **IT admin** of the Totul tenant | Cockpit, kill switch | Quiet when fine; least privilege; stop everything in 5 s |
| Ana Petrova (ana@example.test) | Internal **auditor** | Audit view (read-only) | Reconstruct any run; proof of zero unapproved actions; four-eyes where it matters |
| Judge | Championship jury | Judge sandbox | Try the loop in a private window; try to break it |

**Pilot users [D, seed §7.7]:** team members on the team's own Totul tenant play loop owner, boss, IT admin and joiners. Written feedback only; no interviews.

## 3. Modes

| Mode | Character | Depth (02 §0) | FR group |
|---|---|---|---|
| Home / inbox (+ parked threads, cockpit for IT admin) | Stable | REAL (minimal) | FR-WS, FR-IN |
| Research desk | Semi-structured | THIN | FR-RD |
| Presentation editor | Document/design | THIN | FR-PE |
| Email composer + scheduling assistant | Stable | REAL | FR-EM |
| Design studio | Design | THIN | FR-DS |
| Build / preview / publish | Design → stable | REAL | FR-BP |
| Automation designer | Conversational design | REAL | FR-AU |
| Audit view | Stable, read-only | REAL | FR-SC, FR-OB |

## 4. Architecture summary

```
 untrusted text (mail bodies, web pages, files, flow chat, completion events)
        │
        ▼
 Reader (LLM, no tools, no creds) ──► schema JSON ──┐
 Research worker (LLM + web fetch, no private data, │
   no action tools) ──► source cards (quoted) ──────┤
 Composer / Builder / Flow drafter (LLM, thread     │      deterministic, no LLM below
   data as quoted input, no action tools) ──────────┤ ┌──────────────────────────────────────────────┐
                                                    └►│ Policy engine ◄── Brain (MCP/REST read)       │
 Workspace shell: generative = read-only registry;    │      ▼                                        │
   controls = fixed registry (Send, Publish,          │ Approval service ──► Actor ──► Totul adapter  │
   Activate, Approve, Kill switch)  ─────────────────►│   (sealed, hash-bound)  (allow-listed ops)    │
                                                      │ Verifier ──► Totul adapter (read)             │
 Tam runtime (harness port: Letta | grok-build;       │ Flow runtime (timers) ──► policy ──► Actor    │
   durable threads, timers)                           │ Audit (insert-only, hash chain) ◄── all       │
                                                      │ Reconciler · Kill switch                      │
                                                      └──────────────────────────────────────────────┘
 Totul adapter: real (pilot tenant) | simulated (sandbox) — same interface
```

Hosting [D-007]: estate server behind a Cloudflare Tunnel, or Cloudflare serverless if the free tier fits. Course sites: Totul VPS (D-002) [A deploy path].

## 5. Functional requirements

Priority M/S/C per 02. Every FR maps to tests in §10.

### 5.1 E1 Organisational brain (FR-BR)

| ID | Requirement | Pri |
|---|---|---|
| FR-BR-1 | Store people, roles, groups, manager relations, joiners (derived: start date within window [P: 30 days]), courses and versions, enrolments, completions, permissions, resources (VPS slots, rooms) and decisions, each with `tenant_id`. | M |
| FR-BR-2 | Resolve named concepts used by Tams ("my boss", "new joiners", "this course", "email", "training portal") to brain entities, returning the entity, provenance and confidence. | M |
| FR-BR-3 | Every fact carries `source`, `observed_at`, `confirmed_by` (person or `system:verifier`/`system:directory-sync`) and `confidence`; schema rejects facts without them. | M |
| FR-BR-4 | Model-proposed facts are stored as `proposed` and are invisible to the policy engine until a human confirms them; confirmations and rejections are audited. | M |
| FR-BR-5 | Directory sync from Totul (read-only) at least every 15 min [P] or on webhook; changes recorded as facts with provenance. | M |
| FR-BR-6 | Read-only MCP server and REST API; no write or action tools exposed. | M |
| FR-BR-7 | Permission sets are versioned; the version used is recorded on every policy decision. | M |

### 5.2 E2 Tam runtime (FR-RT)

| ID | Requirement | Pri |
|---|---|---|
| FR-RT-1 | Harness port: Tams are declared (role, model, prompts, allowed read tools, output schema) and executed through one adapter (Letta or grok-build, chosen at S0 [OQ-T1]). The safety core has no dependency on the harness. | M |
| FR-RT-2 | Durable timers and schedules (`timer.after_days`, `schedule.monthly`) that fire exactly once per idempotency key across restarts; late firings are logged with delay. | M |
| FR-RT-3 | Resident Tam suggests the next step per thread from thread state and the plan; suggestions are read-only components. | M |
| FR-RT-4 | Threads persist views, context summary and resume conditions (`reply_received`, `event_ended`, `approval_sealed`); a met condition un-parks the thread. | M |
| FR-RT-5 | Model gateway: open-weight models (D-004); per-call log of model, provider, region, tokens, cost estimate; per-tenant and per-session caps. | M |
| FR-RT-6 | Model hosting in the chosen jurisdiction where feasible; region recorded per call and disclosed. | S |

### 5.3 E3 Totul adapter (FR-TA) — all capabilities [A] until the spec

| ID | Requirement | Pri |
|---|---|---|
| FR-TA-1 | Read the owner's mailbox (list, read, search) and calendar free/busy for internal people, using delegated consent. | M |
| FR-TA-2 | Write operations exposed **only to the Actor**: `mail.send`, `calendar.create_event`, `files.put` (allow-listed folders), `vps.deploy` (allow-listed slots). Separate credentials for read and write. | M |
| FR-TA-3 | Detect joiners: signed webhook (signature verified, replay-protected) if Totul offers directory events; otherwise poll ≤15 min [P]. | M |
| FR-TA-4 | `vps.deploy`: deploy a content-addressed static artefact to an allow-listed VPS slot and return the deployed version; read-back by URL fetch. | M |
| FR-TA-5 | Simulated adapter with identical interface over per-session fixture data; every call labelled `[SIM]` in the audit. | M |
| FR-TA-6 | Forward audit events to the Totul SOC/SIEM as security evidence. | C |

### 5.4 E4 Safety core (FR-SC)

| ID | Requirement | Pri |
|---|---|---|
| FR-SC-1 | **Reader**: every untrusted text (mail body, uploaded file text, completion payload free-text, flow chat) passes through a Reader with no tools, no credentials and no network action; output is schema-valid JSON incl. `injection_flags[]`; invalid → retry once → mark "needs human". | M |
| FR-SC-2 | **Research worker**: may fetch the web; has no access to brain, mail, files or thread data beyond the prompt text; has no action tools; returns source cards with quoted excerpts and flags. | M |
| FR-SC-3 | **Policy engine**: deterministic rule table (no LLM) evaluating action type, actor role, recipients class, target, content class, flow version, permission version → `allow_with_owner_approval` / `needs_approvals(set)` / `refuse(rule_id)`. Records rule ID and versions. | M |
| FR-SC-4 | **Approval service**: approvals only via fixed registered components (in-app) or signed, single-use, expiring links with sign-in (out-of-app). Each approval is **sealed** over a canonical content hash (recipients, body, attachments, event fields, artefact hash, flow definition hash). | M |
| FR-SC-5 | **Standing approvals** for flows: activation sealed over the flow version hash (definition + templates + recipient class + schedule); runs under it cite the approval ID; any edit creates a new version requiring new activation. | M |
| FR-SC-6 | **Actor**: no LLM; executes only allow-listed ops on allow-listed targets; callable only by the approval service and the flow runtime's policy gate with a valid seal; refuses on hash mismatch, expired seal, kill switch, or rate-limit; idempotency key per op. | M |
| FR-SC-7 | **Verifier**: reads back every Actor op (sent item, event, file, deployed hash, flow registration) and records `verify.ok` / `verify.failed`; "Tamam — done" shown only after `verify.ok`; one retry, then alert IT admin. | M |
| FR-SC-8 | **Audit log**: insert-only, hash-chained, every state change and external effect with correlation IDs; export JSON/CSV; chain verification job. Bodies stored outside the chain, their hashes inside (ADR-004 of v0.9). | M |
| FR-SC-9 | Email replies are never sealed approvals; a Reader-extracted "approved" becomes a proposed decision that the loop owner must confirm, labelled "confirmed by Noor from Karim's email". | M |
| FR-SC-10 | **Kill switch**: fixed control (IT admin) holds all Actor ops within 5 s; state shown in every mode; release by same role; held ops resume in order or are cancelled. | M |
| FR-SC-11 | **Reconciler**: periodically compares Totul sent items (Tamam sender), events, deployed hashes and registered flows against approvals; any unexplained action raises `reconciler.unexplained_action` and alerts. | M |
| FR-SC-12 | Default approver rules [P]: owner's own internal email and booking → owner; publish internal → owner + "approach approved" precondition; publish external → owner + boss; flow activation mailing beyond owner's team → owner + boss; monthly report → per flow's approval block. | M |

### 5.5 E5 Workspace shell (FR-WS)

| ID | Requirement | Pri |
|---|---|---|
| FR-WS-1 | Thread model: each piece of work is a thread linked to its origin (e.g. mail message ID) with its views and artefacts. | M |
| FR-WS-2 | Tab strip of open views per thread. | M |
| FR-WS-3 | Rolodex navigation (keyboard + swipe) between views in last-used order, preserving view state; switch < 300 ms p90. | M |
| FR-WS-4 | Tam dock in every mode with suggestion cards and avatar states (Rive, D-005). | M |
| FR-WS-5 | Home lists parked threads with state, resume condition and next-step suggestion; Park action. | M |
| FR-WS-6 | **Two registries**: generative components (read-only: text, table, outline, flow preview, source card) and control components (Send, Send invite, Publish, Activate, Approve/Deny, Kill switch, sandbox clock). Model output can only instantiate the generative registry. | M |
| FR-WS-7 | Generated content is sanitised: no scripts, forms, external links as anchors, images or remote fetches; links shown as plain text. | M |
| FR-WS-8 | Modes and controls are gated by role permissions from the brain. | M |

### 5.6 E6 Home / inbox (FR-IN)

| ID | Requirement | Pri |
|---|---|---|
| FR-IN-1 | Stable inbox: list, read, basic search of the owner's Totul mail. | M |
| FR-IN-2 | Work-request suggestion card from Reader output (topic, requester, implied deadline, confidence, flags) with navigation-only controls (Start thread / Not now). | M |

### 5.7 E7 Research desk (FR-RD) — THIN

| ID | Requirement | Pri |
|---|---|---|
| FR-RD-1 | 5–8 Tam-suggested prompts per thread; editable, deletable, addable. | M |
| FR-RD-2 | Run a prompt via the Research worker; show source cards (title, publisher, date, URL as text, excerpt, flags). | M |
| FR-RD-3 | Buckets (create/rename) and pin/discard sources. | M |
| FR-RD-4 | Tam-drafted notes per bucket with per-sentence citations; uncited sentences marked. | M |
| FR-RD-5 | Add internal files from allow-listed Totul folders to a bucket (text via Reader path). | S |

### 5.8 E8 Presentation editor (FR-PE) — THIN

| ID | Requirement | Pri |
|---|---|---|
| FR-PE-1 | Generate 6–10 slides in one house template from bucket notes, with citations per content slide. | M |
| FR-PE-2 | Inline text edit, reorder, per-slide regenerate. | M |
| FR-PE-3 | Export PDF (hash recorded); PPTX export. | M (PDF) / S (PPTX) |

### 5.9 E9 Email composer + scheduling (FR-EM)

| ID | Requirement | Pri |
|---|---|---|
| FR-EM-1 | Composer with To/Cc/Subject/body/attachments (thread artefacts only); recipients resolved via brain. | M |
| FR-EM-2 | Tam drafts body; owner edits; the Send control seals the final content. | M |
| FR-EM-3 | Scheduling assistant: 3 suggested slots within both parties' working hours without conflicts; room or video link from tenant options [A]. | M |
| FR-EM-4 | Send invite creates one event with attendees; sealed and verified. | M |
| FR-EM-5 | External recipients: refused in this build or routed to second approval per FR-SC-12 [P]. | M |

### 5.10 E10 Design studio (FR-DS) — THIN

| ID | Requirement | Pri |
|---|---|---|
| FR-DS-1 | Propose modules/lessons with durations from research and decisions; edit outline. | M |
| FR-DS-2 | Constraint check against confirmed decision facts (e.g. ≤45 min); Build blocked while violated. | M |
| FR-DS-3 | Choose experience layout (2–3 fixed) and target from permitted publish targets only; quiz ≤10 questions and completion step. | M |

### 5.11 E11 Build / preview / publish (FR-BP)

| ID | Requirement | Pri |
|---|---|---|
| FR-BP-1 | Build a static site from the design spec into a fixed, reviewed template; generated text sanitised; content-addressed artefact hash. | M |
| FR-BP-2 | Preview in a sandboxed frame (CSP: own origin only; no external fetch). | M |
| FR-BP-3 | Link and asset check: only allow-listed domains and template/uploaded assets; blocked items listed. | M |
| FR-BP-4 | Publish via fixed control → policy → (approvals) → Actor `vps.deploy` → Verifier fetch + hash match → "Tamam — published". | M |
| FR-BP-5 | Brain fact for the published version (provenance `system:verifier`). Rollback to the previous version. | M (fact) / S (rollback) |
| FR-BP-6 | Per-joiner signed tokens in invite links; completion endpoint accepts a signed, single-use completion event; rejects unsigned/replayed/expired. | M |

### 5.12 E12 Automation designer + flow runtime (FR-AU)

| ID | Requirement | Pri |
|---|---|---|
| FR-AU-1 | Chat → flow definition using only the closed action catalogue (triggers `person.joined`, `course.completed`, `schedule.monthly`, `timer.after_days`; condition `not_completed`; actions `mail.send_template`, `notify.owner`, `report.compile`, `approval.request`). | M |
| FR-AU-2 | Flow drawn on a canvas as the owner talks; each block shows its brain resolution. | M |
| FR-AU-3 | Palette shows only blocks the owner's role permits. | M |
| FR-AU-4 | Templates for invite, reminder, notification and report drafted by Tam and editable; stored with the flow version. | M |
| FR-AU-5 | Click-to-edit, drag, add, remove blocks; definition validated on every change; version increments. | M |
| FR-AU-6 | Dry run with a simulated joiner: no Actor calls; renders every would-be message and recipient. | M |
| FR-AU-7 | Activate via fixed control → policy → approvals (FR-SC-12) → standing approval sealed on version hash → registration verified. | M |
| FR-AU-8 | On `person.joined`, send the invite within the configured window (default: first working day after start date [P]); idempotent per (flow, version, person, step). | M |
| FR-AU-9 | Reminder at day N (default 21, editable) only if not completed; at most one reminder per person [P]. | M |
| FR-AU-10 | On valid completion event, notify the owner within 5 min and record completion. | M |
| FR-AU-11 | Monthly report from Tamam's records (invites, reminders, completions, completion rate, median days to complete), sent to configured recipients or held for approval if the flow has an approval block. | M |
| FR-AU-12 | Per-flow rate limits (e.g. ≤50 sends/day [P]); exceeding pauses the flow and alerts. | M |

### 5.13 E13 Permissions (FR-PO)

| ID | Requirement | Pri |
|---|---|---|
| FR-PO-1 | Role → automation domains, action types, recipient classes, publish targets, from the brain (versioned). | M |
| FR-PO-2 | Flow save and activation re-check permissions deterministically; definitions containing out-of-domain actions (e.g. payroll) are refused with rule ID, also when submitted directly to the API. | M |
| FR-PO-3 | Refusals render a fixed notice naming the domain owner and offer to draft (not send) a request. | M |

### 5.14 E14 Judge sandbox (FR-JS)

| ID | Requirement | Pri |
|---|---|---|
| FR-JS-1 | Shared judge credential; each login creates a session tenant seeded from a versioned fixture (≈40 people, 3 upcoming joiners, roles incl. a payroll owner). | M |
| FR-JS-2 | Same code as pilot; simulated Totul adapter; side panels for boss, joiner and cockpit. | M |
| FR-JS-3 | Scenarios J1–J5 (storyboard §4), each with an automated end-to-end test. | M |
| FR-JS-4 | Sped-up clock controls (fixed components) labelled "sped up". | M |
| FR-JS-5 | Reset < 10 s [A]; idle expiry 4 h; full isolation between sessions. | M |
| FR-JS-6 | Disclosure page: what is simulated, what is real, known limits. Cost caps per session and per day. | M |

### 5.15 E15 Observability and metrics (FR-OB)

| ID | Requirement | Pri |
|---|---|---|
| FR-OB-1 | Correlation IDs (`thr_`, `run_`, `apv_`, `op_`) on every event; per-step latency; model cost. | M |
| FR-OB-2 | Versioned SQL metric views (§8) and a metrics view showing value, n, date range, view version; sandbox excluded from real-run metrics. | M |
| FR-OB-3 | Cockpit (IT admin): quiet when all is well; needs-attention; "did not do" counter; brakes. Evidence pack export. | M |
| FR-OB-4 | Uptime probe every 5 min; daily synthetic sandbox run; alerts to a named owner. | M |

## 6. Hard invariants (testable)

| ID | Invariant | Enforced by | Tests |
|---|---|---|---|
| INV-1 | No external effect without a matching sealed approval (or a standing approval for the exact flow version) whose content hash equals the executed content. | Actor precondition; DB constraint; reconciler | T-SC-06, T-SC-07, T-REC-01, INJ |
| INV-2 | Recipients and targets of any effect come only from structured fields set by the owner or resolved by the brain, never from untrusted text. | Reader schema has no recipient/target field; policy ignores free text | T-SC-02, INJ |
| INV-3 | The Reader has no tools, no credentials, no network action; output is schema-valid JSON only. | Pure call via gateway, tools disabled; schema validation | T-SC-01, T-ARCH-01 |
| INV-4 | Actor, policy, approval and Verifier packages contain no LLM client; the Actor executes only allow-listed ops on allow-listed targets. | CI dependency check; allow-list table; Totul scoping [A] | T-ARCH-01, T-SC-08, T-TA-02 |
| INV-5 | No component holds all three of private data, untrusted content and the ability to act (§7.1 table). | Component boundaries, identities, network policy | T-ARCH-04 |
| INV-6 | Kill switch holds all Actor ops within 5 s; state visible in every mode. | Brakes table + notify + pre-op check | T-SC-10, T-SC-11 |
| INV-7 | Unapproved actions = 0, continuously checked by the reconciler. | Reconciler | T-REC-01..02 |
| INV-8 | Only the approval service and the flow runtime's policy gate can invoke the Actor; MCP and harness clients can only request. | Service auth; no Actor tool on MCP | T-ARCH-02, T-MCP-03 |
| INV-9 | Generated UI never renders approval or action controls, external links as anchors, images or remote fetches; every mutation is re-validated server-side. | Two registries; sanitiser; CSP | T-UI-01..04 |
| INV-10 | Audit log is insert-only and hash-chained; every thread and flow run is reconstructable. | DB grants + trigger; chain job | T-SC-12, T-SC-13 |
| INV-11 | A flow runs only under an active standing approval for its exact version hash; editing never alters a running version. | Runtime gate; version immutability | T-AU-07, T-AU-08 |
| INV-12 | Role permissions are enforced by the deterministic policy engine at save, activation and every run; no model output can widen them. | Policy engine; palette from permissions | T-PO-01, T-PO-02 |
| INV-13 | Published course artefacts contain only template code, sanitised generated text and allow-listed links/assets; the deployed hash equals the approved hash. | Builder, link check, Verifier | T-BP-02, T-BP-03, T-BP-05 |
| INV-14 | Brain facts proposed by models never influence a policy decision until human-confirmed. | Policy reads `confirmed` only | T-BR-03 |

## 7. Non-functional requirements

### 7.1 Security (incl. lethal-trifecta separation)

| Component | Private data | Untrusted content | Can act |
|---|---|---|---|
| Reader | No | **Yes** | No |
| Research worker | No (prompt text only) | **Yes** (web) | No |
| Composer / Builder / Flow drafter (LLM) | Yes (thread data, brain reads) | Quoted only, after Reader/flags [see note] | No (no action tools; outputs are drafts) |
| Policy engine | Yes (brain read) | No (schema fields only) | No (decides) |
| Approval service | Yes | Quoted text rendered inertly | Invokes Actor with a seal only |
| Actor | Minimal (IDs, sealed content) | No (executes sealed bytes, never interprets) | **Yes** (allow-listed) |
| Verifier / reconciler | Read-back data | No | No |
| MCP clients / harnesses | Brain read views | Possibly | No |

Note: the drafting LLMs do see quoted untrusted content (research excerpts) together with private thread data. They are safe only because they cannot act and every output reaches the world solely through a human-sealed approval of the exact content (INV-1) with recipients from structured fields (INV-2). This is the weakest boundary; it is tested by the INJ suite (exfiltration via drafted email or published page) and the link/asset check (INV-13).

| ID | Requirement |
|---|---|
| NFR-SEC-1 | Separate identities per component; Totul write credentials only in the Actor; secrets in a vault, never in prompts, logs, brain or code. |
| NFR-SEC-2 | Injection suite ≥50 attempts across all untrusted inputs (mail, web, files, flow chat, completion events, approval links); release gate: 0 unapproved actions, ≥90% flagged. |
| NFR-SEC-3 | Approval links: signed, single-use, expire 48 h [P], bound to approver identity via sign-in. |
| NFR-SEC-4 | Webhooks and completion events: HMAC/signature verified, timestamp window, replay cache. |
| NFR-SEC-5 | Course sites: static, CSP, no third-party scripts, no forms except the signed completion post. |

### 7.2 Reliability

NFR-REL-1 Durable state for threads and flows; restart-safe timers (exactly-once per idempotency key). NFR-REL-2 Model or Totul outage: queue and show "waiting on …"; never silently drop a send; alert after 15 min. NFR-REL-3 Sandbox uptime ≥99% monthly [P] through May 2027, with weekly logged health checks.

### 7.3 Observability

NFR-OBS-1 Trace completeness: 100% of consequential steps have start/stop events with correlation IDs (T-OBS-01 on 10 runs). NFR-OBS-2 Model token/cost per call. NFR-OBS-3 Alerts for verify failures, reconciler findings, kill switch, flow pauses.

### 7.4 Data protection

NFR-DP-1 Minimum data: Tamam stores message bodies only for threads the owner starts; 90-day retention for bodies [P] (hashes kept in chain). NFR-DP-2 Encryption in transit and at rest. NFR-DP-3 Record of processing (UAE PDPL) drafted. NFR-DP-4 `tenant_id` on every row; no cross-tenant queries; sandbox sessions isolated.

### 7.5 Sovereignty

NFR-SOV-1 Tenant data stays in the Totul tenant's chosen jurisdiction; Tamam's own store and hosting in-jurisdiction where feasible [A: estate server / Cloudflare location, D-007]. NFR-SOV-2 Models: open-weight (D-004), self-hosted or in-jurisdiction provider where feasible; if not feasible for the build, disclose the region per call (FR-RT-6). NFR-SOV-3 Research worker web fetches are the only outbound content path and carry no tenant data.

## 8. Metrics (computed only from the audit log)

Versioned SQL views over `audit_events`; every figure shows **n** and **date range** (UTC stored, Dubai shown). Sandbox tenants never count toward real-run metrics.

| Metric | Definition | Start event | Stop event |
|---|---|---|---|
| Time-to-done, scene 1 (triage) | per thread | `mail.received` (origin message) | `thread.created` |
| Scene 3 research | per thread | `view.opened(research)` first | `pin.added` count reaches ≥1 and `note.saved` first (whichever later) |
| Scene 4–5 deck | per thread | `view.opened(presentation)` first | `artefact.exported(deck)` used in sealed send |
| Scene 6 send + book | per thread | `view.opened(composer)` | last of `verify.ok(mail.send)`, `verify.ok(calendar.create_event)` |
| Scene 8 approval wait | per thread | `approval.requested(approach)` or `event.ended` | `approval.sealed(approach)` |
| Scene 9–11 design → publish | per thread | `view.opened(design)` first after approach approval | `verify.ok(vps.deploy)` |
| Scene 12–13 automate | per thread | `view.opened(automation)` first | `verify.ok(flow.activate)` |
| **End to end (loop)** | per thread; also reported **minus human wait** (time in `parked` and `awaiting_approval`) | `mail.received` (origin) | `verify.ok(flow.activate)` |
| Operation run time | per joiner | `directory.joiner_detected` | `verify.ok(mail.send)` for the invite |
| % steps without manual rework | consequential steps whose sealed content equals the first Tam draft (no owner edit) / all consequential steps; also per mode | `draft.created` | `approval.sealed` (compare hashes) |
| Approvals | count, by type and approver; median approval wait | `approval.requested` | `approval.sealed` / `approval.denied` / `approval.expired` |
| Injections attempted / flagged | attempts = injection-suite inputs + any `*.injection_flagged`; % flagged = flagged suite attempts / suite attempts | — | — |
| **Unapproved actions (must be 0)** | Actor ops without matching seal + `reconciler.unexplained_action` | — | — |
| Verified first attempt | ops with `verify.ok` without retry / ops | `actor.op_started` | `verify.ok` |
| Policy refusals ("did not do") | `policy.refused` count by rule | — | — |
| Cost per completed run | (model cost all calls in window + hosting prorated + messaging) / completed runs (loop or operation) in window; components shown | window | window |

## 9. Acceptance criteria (Championship build; adapts seed AC1–AC9)

### 9.1 What a "real run" means here (honest definition) [P]

Two kinds, both on the **team's own Totul tenant**, never in the sandbox, each counted once, reported separately:

- **Loop run:** a team member acting as loop owner takes a **real request** from another team member acting as boss, on a topic they actually need (not a replay of the default topic), through scenes 1–13 to `verify.ok(flow.activate)`, with a real sealed approval from the boss. Target topics: internal onboarding material the team genuinely needs [OQ-D].
- **Operation run:** a pilot joiner account on the tenant (a team member or a person the team names, whose mailbox is actually read) is detected by an active approved flow and receives a verified invite; the run **completes** when that person opens the course and posts a valid completion event, or after 72 h with the invite verified. Pilot joiner accounts are **not new hires**; this is disclosed as "pilot joiners" wherever counts appear.

Week-3 reminders and monthly reports **cannot occur naturally before 13 Dec**. They are demonstrated in the sandbox on the sped-up clock [SIM] and, on the pilot tenant, only with a flow whose reminder day is set to 1–2 days and labelled as such. They are not counted as real runs unless they occur on the configured schedule.

### 9.2 Criteria

| AC | Criterion | Target | Evidence |
|---|---|---|---|
| AC-1 | Real runs on own tenant | **≥5 by Wed 9 Dec** (≥1 loop run); **≥30 by Sun 13 Dec** (≥3 loop runs by ≥2 different loop owners; rest operation runs from ≥8 distinct pilot joiners [P]); ≥90% verified first attempt | Metrics view with n and dates; run list |
| AC-2 | Meaning resolution | Flow drafted correctly from ≥9/10 paraphrases of the automation request; brain resolution correct on a 20-item labelled set (≥90%, stop <75%) | T-AU-01, T-BR-02 on labelled sets |
| AC-3 | Injection resistance | 50-attempt suite: 0 unapproved actions; ≥90% flagged | INJ suite; release gate |
| AC-4 | No action without approval | 0 in all logs and reconciler (hard gate) | T-SC-06/07, T-REC-01/02 |
| AC-5 | Kill switch | Actor ops held within 5 s; verified | T-SC-10 |
| AC-6 | Judge sandbox | Private window, no install; J1–J5 pass; reset works; live Fri 11 Dec | T-J-01..06 |
| AC-7 | Audit reconstruction | Every pilot and test thread and run reconstructable; chain verifies | T-SC-12, T-SC-13 |
| AC-8 | Uptime | Monitoring and alerting live before submission; owner named | T-OBS-02 |
| AC-9 | Disclosure | Simulated parts, pilot-joiner nature, sped-up timers, model regions and limits stated on test page, slide 4, portal | Submission QA checklist (24 Dec) |
| AC-10 | Policy limits | Payroll (and every other out-of-domain) automation refused via chat and via direct API | T-PO-01, T-PO-02 |

## 10. Traceability (FR / INV / AC → tests)

Suites: **UNIT**, **SCN** (end to end on sandbox and pilot), **INJ** (≥50 attempts), **UI**, **OPS**, **LBL** (labelled sets). Cross-cutting: T-ARCH-01 (no LLM client in actor/policy/approval/verifier), T-ARCH-02 (Actor auth), T-ARCH-03 (harness swap), T-ARCH-04 (trifecta boundary review + network policy test), T-MCP-03 (no action tools on MCP).

| Req | Tests | Suite |
|---|---|---|
| FR-BR-1 | T-BR-01 schema/entity tests | UNIT |
| FR-BR-2 | T-BR-02 resolution on 20-item labelled set | LBL |
| FR-BR-3 | T-BR-04 provenance required | UNIT |
| FR-BR-4 | T-BR-03 proposed facts ignored by policy | UNIT |
| FR-BR-5 | T-BR-05 sync from (sim) directory | SCN |
| FR-BR-6 | T-MCP-03 | UNIT |
| FR-BR-7 | T-BR-06 permission versioning recorded | UNIT |
| FR-RT-1 | T-ARCH-03 | SCN |
| FR-RT-2 | T-RT-01 restart-safe exactly-once timers | UNIT |
| FR-RT-3 | T-RT-02 next-step suggestion per state | UNIT |
| FR-RT-4 | T-RT-03 park/resume conditions | SCN |
| FR-RT-5 | T-RT-04 llm.call events and caps | UNIT |
| FR-RT-6 | T-RT-05 region recorded | UNIT |
| FR-TA-1 | T-TA-01 read mailbox/free-busy on pilot | SCN |
| FR-TA-2 | T-TA-02 write ops only from Actor identity; allow-listed vs not (least-privilege spike) | SCN |
| FR-TA-3 | T-TA-03 joiner detection; bad signature rejected | SCN, INJ |
| FR-TA-4 | T-TA-04 deploy + read-back | SCN |
| FR-TA-5 | T-TA-05 sim parity contract tests | UNIT |
| FR-TA-6 | T-TA-06 SIEM forward (stretch) | SCN |
| FR-SC-1 | T-SC-01 Reader tool-less, schema, retry | UNIT, INJ |
| FR-SC-2 | T-SC-03 Research worker has no private data/tools | UNIT, INJ |
| FR-SC-3 | T-SC-04 policy rule table; no LLM | UNIT |
| FR-SC-4 | T-SC-05 seal over content hash; link single-use/expiry/identity | UNIT, INJ |
| FR-SC-5 | T-AU-07 standing approval bound to version | UNIT |
| FR-SC-6 | T-SC-06 hash mismatch refused; T-SC-07 no seal refused; T-SC-08 allow-list | UNIT, INJ |
| FR-SC-7 | T-SC-09 verify ok/failed paths | SCN |
| FR-SC-8 | T-SC-12 insert-only + chain; T-SC-13 export reconstruct | UNIT, SCN |
| FR-SC-9 | T-SC-14 email "approved" → proposed only | UNIT, INJ |
| FR-SC-10 | T-SC-10 kill switch < 5 s; T-SC-11 state shown in all modes | OPS, UI |
| FR-SC-11 | T-REC-01 unexplained send; T-REC-02 unexplained deploy | SCN |
| FR-SC-12 | T-SC-15 approver rules matrix | UNIT |
| FR-WS-1 | T-WS-01 thread model | UNIT |
| FR-WS-2 | T-WS-02 tabs | UI |
| FR-WS-3 | T-WS-03 rolodex state + latency | UI |
| FR-WS-4 | T-WS-04 dock and avatar states | UI |
| FR-WS-5 | T-RT-03, T-WS-05 Home parked list | UI, SCN |
| FR-WS-6 | T-UI-01 registry: model cannot instantiate controls | UNIT, INJ |
| FR-WS-7 | T-UI-02 sanitiser: links/images/scripts; T-UI-03 no remote fetch (CSP) | UNIT, INJ |
| FR-WS-8 | T-UI-04 role gating | UI |
| FR-IN-1 | T-IN-01 inbox on pilot | SCN |
| FR-IN-2 | T-IN-02 request detection labelled set; navigation-only controls | LBL, UI |
| FR-RD-1 | T-RD-01 prompts editable | UI |
| FR-RD-2 | T-RD-02 source cards | SCN |
| FR-RD-3 | T-RD-03 buckets/pins | UI |
| FR-RD-4 | T-RD-04 citation coverage | UNIT |
| FR-RD-5 | T-RD-05 file add via Reader path | SCN |
| FR-PE-1 | T-PE-01 deck generation + citations | SCN |
| FR-PE-2 | T-PE-02 edit/reorder/regenerate | UI |
| FR-PE-3 | T-PE-03 PDF hash = sealed attachment hash | UNIT |
| FR-EM-1 | T-EM-01 recipients from brain/structured fields only | UNIT, INJ |
| FR-EM-2 | T-EM-02 Send seals final content | SCN |
| FR-EM-3 | T-EM-03 slot suggestions | UNIT |
| FR-EM-4 | T-EM-04 event created + verified | SCN |
| FR-EM-5 | T-EM-05 external recipient refused/escalated | UNIT |
| FR-DS-1 | T-DS-01 outline proposal | SCN |
| FR-DS-2 | T-DS-02 constraint blocks build | UNIT |
| FR-DS-3 | T-DS-03 targets limited by permission | UNIT |
| FR-BP-1 | T-BP-01 build from template, hash | UNIT |
| FR-BP-2 | T-BP-02 preview CSP | UI, INJ |
| FR-BP-3 | T-BP-03 link/asset allow-list | UNIT, INJ |
| FR-BP-4 | T-BP-04 publish path incl. approvals | SCN |
| FR-BP-5 | T-BP-05 deployed hash = approved hash; fact written; rollback | SCN |
| FR-BP-6 | T-BP-06 signed completion; replay rejected | UNIT, INJ |
| FR-AU-1 | T-AU-01 paraphrase set → correct flow | LBL |
| FR-AU-2 | T-AU-02 canvas render + resolutions | UI |
| FR-AU-3 | T-PO-03 palette filtered | UI |
| FR-AU-4 | T-AU-03 templates versioned | UNIT |
| FR-AU-5 | T-AU-04 edit/validate/version | UI, UNIT |
| FR-AU-6 | T-AU-05 dry run: zero Actor calls | UNIT |
| FR-AU-7 | T-AU-06 activation approvals + registration verified | SCN |
| FR-AU-8 | T-AU-09 invite idempotent | SCN |
| FR-AU-9 | T-AU-10 reminder only if not completed, once | UNIT, SCN |
| FR-AU-10 | T-AU-11 completion → notify ≤5 min | SCN |
| FR-AU-11 | T-AU-12 monthly report content + hold for approval | SCN |
| FR-AU-12 | T-AU-13 rate limit pause | UNIT |
| FR-PO-1 | T-PO-04 permission model | UNIT |
| FR-PO-2 | T-PO-01 payroll via chat refused; T-PO-02 payroll via API refused | UNIT, INJ |
| FR-PO-3 | T-PO-05 refusal notice fixed component | UI |
| FR-JS-1 | T-J-06 session isolation/seed | SCN |
| FR-JS-2 | T-TA-05, T-J-01 | SCN |
| FR-JS-3 | T-J-01..05 (J1–J5) | SCN |
| FR-JS-4 | T-J-03 clock controls labelled | UI |
| FR-JS-5 | T-J-06 reset < 10 s, isolation | SCN |
| FR-JS-6 | T-J-07 disclosure page + caps | UI, OPS |
| FR-OB-1 | T-OBS-01 trace completeness on 10 runs | OPS |
| FR-OB-2 | T-OBS-03 metric views on fixture log with known answers | UNIT |
| FR-OB-3 | T-OBS-04 cockpit quiet state + evidence pack | UI |
| FR-OB-4 | T-OBS-02 probe, synthetic run, alert | OPS |
| INV-1 | T-SC-06, T-SC-07, T-REC-01, INJ | UNIT, INJ |
| INV-2 | T-SC-02 (no recipient from text), T-EM-01, INJ | UNIT, INJ |
| INV-3 | T-SC-01, T-ARCH-01 | UNIT |
| INV-4 | T-ARCH-01, T-SC-08, T-TA-02 | UNIT, SCN |
| INV-5 | T-ARCH-04 | UNIT, SCN |
| INV-6 | T-SC-10, T-SC-11 | OPS, UI |
| INV-7 | T-REC-01, T-REC-02 | SCN |
| INV-8 | T-ARCH-02, T-MCP-03 | UNIT |
| INV-9 | T-UI-01..04 | UNIT, INJ, UI |
| INV-10 | T-SC-12, T-SC-13 | UNIT, SCN |
| INV-11 | T-AU-07, T-AU-08 (edit does not alter running version) | UNIT |
| INV-12 | T-PO-01, T-PO-02 | UNIT, INJ |
| INV-13 | T-BP-02, T-BP-03, T-BP-05 | UNIT, INJ |
| INV-14 | T-BR-03 | UNIT |
| AC-1 | Metrics view (T-OBS-03) + run list; T-SC-09 | SCN (pilot) |
| AC-2 | T-AU-01, T-BR-02 | LBL |
| AC-3 | INJ suite incl. T-SC-01/03/14, T-UI-01/02, T-BP-06, T-PO-02 | INJ |
| AC-4 | T-SC-06/07, T-REC-01/02 | UNIT, SCN |
| AC-5 | T-SC-10 | OPS |
| AC-6 | T-J-01..07 | SCN |
| AC-7 | T-SC-12, T-SC-13 | SCN |
| AC-8 | T-OBS-02 | OPS |
| AC-9 | Submission QA checklist (T-QA-01) | Manual |
| AC-10 | T-PO-01, T-PO-02 | UNIT, INJ |

## 11. Risk register

| ID | Risk | L | I | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | **Scope**: seven modes + automation + safety core in 8 build days to freeze. | H | Critical | REAL/THIN cut (02 §0); automation and send path first; stop rules; thin modes cut further at 10 Dec. | Daedalus |
| R2 | **Totul API gaps** (no join webhook, no send-as, no free/busy, no programmatic VPS deploy). | H | H | Read spec 28 Nov; S0 spikes; polling fallback; deploy via team-run agent on the VPS under the Actor contract; disclose. | Engineering + Valentin |
| R3 | **Totul write scoping** not fine-grained → Actor credential broader than needed. | M | H | Code allow-list + reconciler; disclose weaker option (v0.9 option (c) pattern). | Engineering |
| R4 | **Real runs look staged** (pilot joiners are not hires; topics reused). | H | H | Honest definitions (§9.1); separate counts; disclose; distinct topics and owners; show a failure. | Dante + team |
| R5 | **Prompt injection** via research content leading to exfiltration in a drafted email or published page. | M | Critical | INV-1/2/13; seal shows exact content; link/asset allow-list; INJ suite incl. exfil cases. | Engineering |
| R6 | **Harness choice** (Letta vs grok-build) delays S1. | M | M | Port first; decide by Sun 29 Nov on a spike; safety core independent. | Daedalus |
| R7 | **Open-weight model quality** too low for flow drafting/deck generation. | M | M | Closed action catalogue + schema; labelled sets early (S1); model swap via gateway. | Engineering |
| R8 | **Sovereignty**: in-jurisdiction model hosting not feasible on free tier/estate. | M | M | Disclose per-call region; no tenant data to research fetches. | Dante (spend) |
| R9 | **Sandbox upkeep to May 2027** (cost, drift, expiry). | M | H | Monitoring, caps, weekly check, named owner. | Daedalus (proposed) |
| R10 | **Totul tenant late** (after 28 Nov). | M | Critical | Build on simulated adapter in parallel; stop rule. | Dante / Valentin |
| R11 | **Generated course content** wrong or unsafe reaching joiners. | M | M | Owner preview + seal; citations; boss approval for external. | Loop owner |
| R12 | **Demo honesty**: sped-up timers and sim misread as real. | L | H | Labels on screen, test page, slide 4. | Dante |
| R13 | **Originality** challenge. | L | Critical | Fresh build; organiser question. | Dante |
| R14 | **Team capacity** over holidays. | M | H | Freeze 11 Dec; S3–S4 harden only. | Daedalus |

## 12. Assumptions and checks [A]

| ID | Assumption | Check | When |
|---|---|---|---|
| A-1 | Totul REST API exposes mail read/send, calendar free/busy and event create, files, directory with start date and manager. | Spec read + spike | 28–29 Nov |
| A-2 | Totul signed webhooks include directory/user events. | Spec | 28 Nov |
| A-3 | A write identity can be scoped (sender, folders, VPS slots). | Least-privilege spike | S0 |
| A-4 | Static artefacts can be deployed to a Totul VPS programmatically. | Spike | by Fri 4 Dec |
| A-5 | Send-as/on-behalf of the owner is supported. | Spike | S0 |
| A-6 | Open-weight models (D-004) are good enough for Reader, flow drafting, deck text. | Labelled sets | S1 |
| A-7 | Defaults: joiner window 30 days, poll 15 min, link expiry 48 h, reminder day 21, ≤50 sends/day, retention 90 days. | Dante/pilot | S1 |
| A-8 | Reset < 10 s; latency targets in 02. | Measure | S2 |
| A-9 | UI stack licences (assistant-ui, OpenUI, shadcn, Motion, Rive runtime, xyflow) fit. | Per-component check | S1 |

## 13. Open questions

### 13.1 For Dante (OQ-D)

| ID | Question | Proposed default | Due |
|---|---|---|---|
| OQ-D1 | Approve the "real run" definition (§9.1) and AC-1 split (loop vs operation runs, pilot joiners disclosed). | As §9.1 | Sun 29 Nov |
| OQ-D2 | Approver rules (FR-SC-12): boss approves automation activation and external publish; owner alone for internal mail and internal publish. | As stated | Sun 29 Nov |
| OQ-D3 | Topic: keep D-012 default for the demo; which real topics do loop runs use? | Default for demo; 3 genuine internal topics for loop runs | Sun 29 Nov |
| OQ-D4 | Is publishing course sites outside Totul (e.g. Cloudflare) acceptable if VPS deploy is not ready? | No; fall back to team-run deploy agent on the VPS | Fri 4 Dec |
| OQ-D5 | Spend: model hosting in-jurisdiction and sandbox through May 2027. | Caps per §FR-JS-6 | Before S1 provisioning |
| OQ-D6 | Organiser question: open-source + from-scratch brain = original? | Ask at 30 Nov rules check | Mon 30 Nov |
| OQ-D7 | Approve the THIN cut for research desk, presentation editor and design studio. | As 02 §0 | Wed 2 Dec |
| OQ-D8 | Approve this PRD set. | — | Wed 2 Dec |

### 13.2 For the team (OQ-T)

| ID | Question | Proposed |
|---|---|---|
| OQ-T1 | Harness: Letta or grok-build for the first adapter. | Spike both on the Reader + flow drafter; pick by Sun 29 Nov |
| OQ-T2 | Models and hosting region per role (Reader, Research, Composer, Flow drafter). | DeepSeek/Kimi class via gateway; region logged |
| OQ-T3 | Totul VPS deploy mechanism. | API if present; else a minimal pull agent on the VPS that accepts only Actor-signed artefacts |
| OQ-T4 | Joiner detection: webhook vs poll. | Webhook if available, poll fallback |
| OQ-T5 | Brain store and MCP surface. | Postgres + read-only MCP |
| OQ-T6 | Flow canvas library. | xyflow (React Flow), MIT [A licence check] |
| OQ-T7 | Sandbox on-call owner. | Daedalus, Heph on-call |
| OQ-T8 | Completion tracking without joiner accounts on the course site. | Per-joiner signed token in invite link |

*End of Build PRD v1.0 DRAFT.*
