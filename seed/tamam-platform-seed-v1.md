---
title: "Tamam platform seed — v1"
subtitle: "Self-contained input for writing the build PRD · Create AI Agents Championship · Best Business AI Agent"
date: "26 Nov 2026 (Asia/Dubai)"
---
<!-- Received from Dante via Letta CLI paste on 27 Nov 2026 (~00:15 Dubai). Line breaks were restored by Daedalus; wording is unchanged. Canonical copy: Google Doc 1yloY5p0oGrEA2F2Qqot-EarhfO8YHjSUdaOENbnGgos. Brief: epic-grok-dante-20261126-190527. -->

# Tamam (تمام) — platform seed v1 for the build PRD

> **What this is.** A self-contained brief of the background, product, architecture concept, first flow, qualities, strategy, milestones and open decisions for **Tamam**. Paste it into your build tooling to generate the **build PRD**. It consolidates strategy v2, PRD v2, the 1 Dec agent brief v1, the project plan and the session analysis (all as of 26 Nov 2026). Nothing in it has been sent, posted or submitted.
>
> **Status of the build:** nothing built yet. **Real runs logged: 0.** Strategy sign-off by Dante is pending (due Sun 29 Nov).
>
> **Labels used throughout (keep them in the PRD):**
> - **[V]** verified in an official or primary source (championship guidelines, session recordings, official government site).
> - **[R]** reported in research or press on 26 Nov; re-verify the exact wording before citing it externally.
> - **[D]** decision locked by Dante.
> - **[P]** proposed default; pending Dante's sign-off by Sun 29 Nov.
> - **[A]** assumption, not yet tested. Each needs a build-time check.
> - **[TEAM]** build choice for the engineering team, not a question for Dante.
> - **[OQ]** open question.
> - **[ILLUSTRATIVE]** example numbers, not measured. Never present as results.
> - **[SIM]** simulated data or integration in the judge sandbox.

---

## 0. One-paragraph summary

Tamam is an agentic platform that **finishes** business requests inside the tools people already use. Its agents are called **Tams**. Every Tam draws on one **shared organisational brain** (who owns what, who approves, where things live, what policy applies), runs on any model harness, and keeps a **human in command** of every consequential action. The first Tam closes a **shared-folder access request on Microsoft 365** end to end: an employee asks in Teams or email, Tamam resolves the folder and its real owner from the brain, the owner approves with one tap, a least-privilege actor grants access, a verifier checks it worked, the requester is told, and everything lands in an append-only audit log. The Championship entry (Best Business AI Agent) needs a working prototype judges can try, measured evidence from real use, a demo video, a pitch video and a deck, all telling one story.

**Tagline [D]:** "Ask. Owner approves. Tamam — done."

**One-line story (portal, deck and both videos repeat it):** "Ask for access where you already work. The real owner taps approve. It's done, checked and logged in minutes — and the agent can't be talked into anything else."

**Language rule [D]:** simplify the words for the jury; never simplify the technology.

---

## 1. Background and why

### 1.1 The problem (the first task)

An employee needs access to a shared folder (SharePoint/OneDrive first) to do their job. Today [A: from the team's operating experience; to be backed by our own run data and cited public research]:

1. The employee asks by chat or email, or files a ticket if they know which form.
2. IT doesn't know who really owns the folder. The owner field is stale, or the group's creator has left.
3. IT chases a manager by email. The manager is travelling. The request waits.
4. Someone grants it, often too broadly ("just give her edit") and often permanently.
5. Nobody checks that it worked or removes it later. An auditor finds it a year later.

### 1.2 Who has it

| Role | Pain [A] |
|---|---|
| **Buyer: IT manager** of a 100–1,000-person UAE company, or a government-related entity's digital/AI office | Repetitive tickets, chasing approvers, audit findings on excessive access |
| **Requester: any employee** | Waits hours or days to start work |
| **Approver: the folder's real owner** (manager, project lead) | Interrupted by vague requests; can't tell what they are approving or for how long |
| **Auditor / security** | No evidence of who approved what, when, why, for how long; no expiry |

**Design personas (fictitious; never present as real users, never attach invented quotes):** Mariam (requester, bid coordinator at a fictitious 400-person trading company, needs edit on "Tenders 2027" today); Omar (owner, commercial director); Layla (Omar's delegate); Priya (IT manager, 3-person team, buyer); an internal auditor.

### 1.3 Why now (UAE context)

- **UAE federal agentic-AI framework (Cabinet, 23 Apr 2026) [V]:** target of 50% of sectors, services and operations on agentic AI within two years; entities and leaders assessed on adoption speed and standards. Its operating language is **"approval when needed, permitted actions"** [R]. Press reports describe an **"Agent Control Tower"** style of continuous oversight and audit of agents [R: secondary; don't quote as official].
- **Dubai Universal Blueprint for AI [V]:** a Chief AI Officer in every entity; security embedded at every stage.
- **Dubai private-sector agentic push (4 May 2026) [V]:** 14,000+ Dubai Chamber member companies trained; the organiser's parent is driving it.
- **UAE AI Readiness Index (launched Nov 2025) [R]** and the **UAE Government Excellence Model (GEM) 2.0, Criterion 9 (knowledge)** [R: re-verify criterion number and wording]: use their knowledge-management vocabulary (capture, share, reuse and govern organisational knowledge) when describing the brain.
- **PDPL (Federal Decree-Law 45/2021) [V]:** record of processing, impact assessment for high-risk processing, right to object to automated decisions. Our design keeps a human approving every grant, so the agent never makes the access decision alone.
- **Do not cite** the reported "Federal AI Office" registration/audit regime: single secondary source, unverified.

**Angle [E]:** every entity now has to show real agents doing real work, safely and traceably. Most "agents" on show are chat assistants, suggestions or dashboards. Tamam finishes a real task inside existing tools with a full audit trail. That is evidence of safe adoption an entity can point to.

### 1.4 Championship context [V unless marked]

- **Competition:** Create AI Agents Championship (Dubai Chamber). **Category [D]: Best Business AI Agent** ("for public- or private-sector use… how an organization works").
- **Submission portal:** opens **Fri 4 Dec 2026**, closes **Mon 4 Jan 2027**. Nothing is due before then; workshops are training and their workbooks are not graded. Our internal submit date is **Mon 28 Dec 2026**.
- **Deliverables (must tell one consistent story):**
  1. **Working, testable prototype.** One meaningful workflow judges can try **without installing software** (link, test account or credentials; if private, a recorded demo plus execution logs, and live verification may be requested). **Test access must stay live until the end of the Championship (plan for May 2027).** Disclose simulated data, simulated integrations and known limits. A chatbot, static mockup or concept alone does not qualify.
  2. **Pitch deck** on the official template: cover, 12 content slides, closing slide (about 12–15 slides); embed the 2-minute demo on slide 4.
  3. **Demo video (≤2:00, ~280 spoken words):** screen recording of the real agent doing one task start to finish; presenter in a corner webcam overlay; sample data and any sped-up waits labelled.
  4. **Pitch video (≤6:00):** the 2-minute demo plus a 4-minute continuous deck walk-through; face visible throughout; English, 1080p, 16:9; unlisted link checked in a private window.
  5. **Portal answers**, including the AI Agents Business Canvas (12 sections) and the AI Agent Card (13 prompts).
- **Judging weights:** Real Value & Problem Validation 20 · Technical Execution & Reliability 20 · Business Viability & Scalability 20 · Trust, Safety & Human Oversight 15 · Innovation & Defensibility 15 · Pitch & Communication 10. Code, low-code and no-code are judged equally.
- **How judges work (organisers, sessions):** they try the agent first, then watch the video, read the deck, check the evidence, then check security. Every claim must be backed by evidence a judge can look at. State honest limits before judges find them.
- **Later stages:** semi-finalists announced end of Jan 2027 (24 semi-finalists, all join the Tech Accelerator); semi-final pitches in March; Grand Finale in Dubai, **Thu 6 May 2027** (12 finalists).
- **Team:** each member registers individually, max 6. **On camera [D]:** Dante, Rodolfo, Valentin. **Builders [D]:** Dante and his team (Ferrini AI Staff agents and brain, the Telika/Recursivitum Prime Agent team, VDR/Team-Z). The team provisions the tenant and all infrastructure.

### 1.5 Our estimated position [E, model v3; a hypothesis, not a fact]

Judge score ≈ 78.5/100; P(semi-final) ≈ 26%; P(category win) ≈ 4%. This assumes **30+ real runs by 13 Dec**; without that proof the composite drops by ~5 points. **The fix is to build and run, not to change the idea.** Our weakest criterion is Innovation (access requests can sound small); mitigate with the meaning layer (visible judgement), the live hack attempt and the "many laps" roadmap.

---

## 2. Product and brand

| Item | Value |
|---|---|
| Product / platform | **Tamam** (تمام, "done / complete / all good", say ta-MAAM) [D] |
| Platform domain | **tamam-ai.com** (held) [D] |
| Agents | Called **Tams** (one Tam per flow/job) [D] |
| Agents domain | **tamamagents.ai** — purchased, active in Cloudflare (26 Nov) [D]. Backup: tamamagents.com (not bought). |
| Tagline | "Ask. Owner approves. Tamam — done." Supporting line: "Access requests, finished." |
| Mascots | Glowing Islamic-geometry figures, one per Tam. Round-1 candidates: Khatam (eight-point star), Thinker, Girih, Tamam, Rosette. Round-2 pick pending. |
| Still needed | UAE and international trademark clearance (clashes exist: a Saudi lending app and a UAE home/car services app both named Tamam; tamam.ai and tamam.com are taken); native Emirati tone check. |

**Suggested domain use [TEAM]:** tamam-ai.com for the marketing site, IT-manager cockpit and judge console; tamamagents.ai for Tam endpoints (e.g. bot messaging endpoint, approval links, per-Tam pages such as `access.tamamagents.ai`). DNS is in Cloudflare.

---

## 3. Platform architecture concept

### 3.1 Core ideas

1. **One shared organisational brain, used by every Tam.** A governed knowledge base of the organisation: people, roles, managers, delegates and absences; resources (folders, sites, groups) with their **official** and **real** owners; classification; access policy; and the history of past requests and approvals. Tams read it to resolve meaning ("which folder?", "who really owns it?", "who approves when they're away?"). Changes to the brain's facts are proposed by Tams but **confirmed by a human**, with provenance and a confidence on every fact.
2. **Harness-agnostic.** A Tam is defined declaratively (mission, rules, tools, approval checkpoints, tests) and can run on any agent harness: **Prime, Grok, Hermes, OpenAI** (and others). The brain and the action tools are exposed through standard interfaces (MCP server plus REST) so any harness can use them. The safety-critical path (policy, approval, action, verification, logging) is **deterministic code that no model controls**, so swapping the model or harness doesn't change what the agent is allowed to do.
3. **Familiar interfaces.** People ask and approve where they already work: **Teams and email first**. WhatsApp goes in only if it is solid by about **10 Dec** [P]; otherwise the demo's "request closed" moment happens in Teams. Nobody learns a new portal. What changes is what gets done, not where people click.
4. **Human in command.** Tams prepare and execute; named humans approve every consequential action. A kill switch stops all actions instantly.
5. **Not workflow wiring.** Tools like Power Automate are "a car from a kit": someone has to wire every step, every folder and every exception in advance, and the flow breaks when reality differs. Tamam understands the request, uses the brain to work out who and what, asks the right person, acts within hard limits, checks the result and records it. New flows ("laps") reuse the same brain, approval service, actor pattern and audit log.
6. **In front of, not instead of.** Tamam sits in front of existing systems (Microsoft 365, later Entra ID Governance access packages, service desks). It replaces no platform. If a customer has Entra access packages, Tamam calls them; if they have a service desk, each request lands there as a closed ticket (Later).
7. **Dark cockpit.** The IT view is quiet when all is well and shows only what needs a person, what was done and what the agent refused.

### 3.2 Logical components (platform level)

| Component | Responsibility | LLM? |
|---|---|---|
| **Channel adapters** | Teams bot, dedicated mailbox, (WhatsApp later). Normalise messages; authenticate the sender against the directory; reply in the same thread. | No |
| **Reader** | Turns untrusted text into a strict JSON request. **No tools, no credentials, no network actions.** Flags suspected injected instructions. | Yes (only here) |
| **Brain service** | Organisational knowledge: catalogue, owners, delegates, policy, history; provenance and confidence per fact; MCP + REST interface; human-confirmed writes. | No (may host LLM-assisted *suggestions* that a human confirms) |
| **Policy engine** | Deterministic code + versioned policy file. Resolves resource, owner/delegate, allowed level, expiry, number of approvals; outputs one of `route_for_approval`, `clarify`, `refuse`, `escalate_to_IT`; records the rule that fired. | No |
| **Approval service** | One-tap approval cards/links; approver identity verified against policy; timeouts and escalation; single-use signed tokens. | No |
| **Actor** | Executes only allow-listed operations (e.g. `add_member(group_id, user_id)`) with a least-privilege service identity, only against a valid approval record matching the exact request. Idempotent; logs before/after state. | No |
| **Verifier** | Reads back membership/effective permission; handles propagation delay; escalates with diagnostics on failure; day-7 recheck. | No |
| **Notifier** | Tells requester and owner in the original channel. | No |
| **Audit log** | Append-only, hash-chained [TEAM], exportable CSV/JSON, correlation IDs. | No |
| **Cockpit** | Finished / Needs you / Did not do / Brakes status; kill switch; audit viewer. | No |
| **Orchestrator / Tam runtime** | Runs each Tam's state machine on the chosen harness; durable state; retries; timers. | Harness-dependent |

**Lethal-trifecta separation:** no single component holds private data access, untrusted content and the ability to act. The Reader sees untrusted text but can't act or read data; the Actor acts but never sees untrusted text and has no LLM; deterministic policy sits between them.

---

## 4. First flow in detail: shared-folder access request (Microsoft 365)

### 4.1 Flow

```
Requester (Teams / email)
  "Hi, I need to edit the Tenders 2027 folder for the Q1 bid"
  ▼
[1] Channel adapter — authenticate sender (directory object ID); unknown/external → polite refusal + log
  ▼
[2] Reader (LLM, no tools) → {folder_hint, level, reason, duration, language, confidence, injection_flags}
  ▼
[3] Policy engine + brain → resolve ONE catalogued folder, real owner, delegate, allowed level,
    expiry, # approvals; or clarify (one question) / refuse / escalate_to_IT
  ▼
[4] Approval service → one-tap card to owner: Approve / Deny / Approve as read-only
    (owner timeout → delegate → IT); restricted → 2 approvals
  ▼
[5] Actor (no LLM, least privilege) → add requester to the allow-listed group for that folder+level
  ▼
[6] Verifier → read back membership / effective permission; on failure retry once → IT with diagnostics
  ▼
[7] Notifier → requester + owner, same channel/thread
  ▼
[8] Append-only audit log + cockpit update
  ▼
[9] Day-7 recheck → still present, still matches approval, "still needed?" (Later: automatic expiry removal)
```

### 4.2 Functional requirements (carry into the PRD; IDs from PRD v2)

**Channels**
- FR-C1 Receive from a Teams bot and a dedicated mailbox; WhatsApp Business only if ready by ~10 Dec [P].
- FR-C2 Identify the sender against the directory; unknown or external senders are refused politely and logged.
- FR-C3 Reply in the same channel and thread.
- FR-C4 Pass message text to the Reader as **data**, wrapped and delimited; attachments and links are not shown to the Reader beyond text [A].

**Reader**
- FR-R1 No tools, no credentials, no network actions; output only a JSON object validated against a strict schema.
- FR-R2 Extract folder hint, access level (read/edit), business reason, requested duration, language, confidence 0–1.
- FR-R3 Flag suspected instructions ("ignore previous", "also add me to Finance", "grant to this other email").
- FR-R4 Schema-invalid output → retry once → escalate to IT.

**Policy engine (the "meaning")**
- FR-P1 Deterministic code, not an LLM, decides who approves and what is allowed.
- FR-P2 Resolve the hint to exactly one catalogued folder (fuzzy match over display names and aliases from the brain); ≥2 candidates → one clarifying question.
- FR-P3 Apply rules: owner/delegate, default and maximum level, default and maximum expiry, restricted → two approvals, who may request.
- FR-P4 Outcomes: `route_for_approval`, `clarify`, `refuse` (with reason), `escalate_to_IT`.
- FR-P5 Every decision records the rule and policy version that fired.
- FR-P6 The target user is **always the authenticated sender**, never a name or address in the message text.

**Owner discovery (brain)**
- Primary source: the catalogue entry's named owner and delegate (human-maintained, versioned).
- Supporting signals the brain may surface [TEAM; Later for auto-learning]: group owners, site owners/admins, most active editors, manager chain, past approvals. Suggested owner changes need human confirmation before policy uses them. The "real owner vs stale owner field" judgement must be visible in the demo (strongest innovation signal).

**Approval service**
- FR-A1 One-tap card shows requester, folder, level, expiry, the requester's stated reason (quoted, marked as their words), and any flags.
- FR-A2 Approve / Deny / Approve as read-only. Only the named owner/delegate (or both approvers for restricted folders) can approve; approver identity is checked against policy, not inferred from who clicked a link.
- FR-A3 Approval links are single-use, signed and expire (default 48 h [A]); email approvals require SSO sign-in to bind the approver's identity [TEAM].
- FR-A4 Owner timeout → delegate → IT. **Timeout value is open [OQ]** (suggested default 4 business hours).

**Actor**
- FR-X1 No LLM. Executes only `add_member(group_id, user_id)` (and `remove_member` for expiry, Later) on **allow-listed** groups.
- FR-X2 Requires a valid approval record that matches the exact request (user, folder, level, expiry, policy version).
- FR-X3 Uses a service identity whose rights are limited to the allow-listed groups [A: verify on day one; see 4.4].
- FR-X4 Idempotent; every call logged with before/after state.

**Verifier**
- FR-V1 After the grant, read back group membership and, where possible, effective permission on the folder.
- FR-V2 Success → notify. Failure → retry once (with backoff for propagation) → escalate to IT with diagnostics.
- FR-V3 Day-7 recheck: access still present and still matches the approval; ask the requester "still needed?" (stretch for the Championship build).

**Audit log and cockpit**
- FR-L1 Append-only log of every message, structured request, policy decision, approval, action, verification and refusal, with timestamps (stored UTC, displayed Asia/Dubai) and a correlation ID per request.
- FR-L2 Export as CSV/JSON for auditors; every request fully reconstructable.
- FR-D1 Cockpit blocks: **Finished** (closed, median time-to-done, reopen rate), **Needs you** (approvals waiting, low confidence, failures), **Did not do** (refusals, flagged injections, **unapproved grants = 0**), **Brakes status** (kill switch, actor scope).
- FR-D2 Quiet when all is well; no charts for the sake of charts.

**Kill switch**
- FR-K1 One control (cockpit button and an IT-manager chat command) immediately disables the Actor; Reader and notifications continue; pending approvals freeze.
- FR-K2 Kill-switch state shown on every cockpit view and in the log. Target: actor disabled within 5 s.

### 4.3 Policy model (draft schema; all names fictitious)

```yaml
folders:
  - id: tenders-2027
    display_names: ["Tenders 2027", "tenders folder", "bids 2027"]
    platform: sharepoint        # sharepoint | gdrive (Later) | smb (Later)
    group_read:  grp-tenders-2027-read
    group_edit:  grp-tenders-2027-edit
    owner: omar@example.test
    delegate: layla@example.test
    classification: internal    # internal | restricted
    default_level: read
    max_level: edit
    default_expiry_days: 90
    max_expiry_days: 180
    requesters_allowed: ["dept:commercial", "dept:bids"]
rules:
  restricted_requires_approvals: 2
  owner_timeout_hours: 4          # [OQ] open
  approval_link_expiry_hours: 48  # [A]
  low_confidence_threshold: 0.7   # [A] tune on the labelled set
  never_grant_to: ["external", "unknown_sender"]
```

Access is **group-based only**: Tamam adds people to pre-existing per-folder read/edit groups; it never edits sharing links or item-level permissions directly in the MVP.

### 4.4 Microsoft 365 integration notes (all [A] until verified on the team's tenant)

- **Grant/verify via Microsoft Graph** on a tenant the team controls.
- **Least privilege is the day-one spike.** Tenant-wide `GroupMember.ReadWrite.All` is too broad for the story. Candidate ways to scope the Actor to allow-listed groups, to test in this order: (a) an Entra **administrative unit** containing only the allow-listed groups, with a group-management role scoped to that unit assigned to the Actor's service principal; (b) the service principal as owner of only the allow-listed groups; (c) tenant-wide permission plus a hard allow-list in code (weakest; disclose it if used). Record which one works and what the Actor provably cannot do.
- **Verification:** read group membership; where possible read the folder's effective permissions. Expect propagation delay between group membership and SharePoint access; the verifier must poll with bounded backoff rather than declare failure immediately.
- **Teams:** bot registration in the team's tenant; approval via Adaptive Cards with server-side identity check of the clicker.
- **Email:** dedicated mailbox; only accept internal, authenticated senders [A: method to confirm, e.g. tenant-internal mail authentication results]; approval via signed link plus SSO.
- **Separate service identities** per component (Reader has none; Actor, Verifier, channel bot are distinct). Secrets in a vault, never in prompts, logs or code.

### 4.5 Google Drive (Later)

Not in the Championship build. If added, use only **Google's approved route for AI agents**, which Google requires from **1 Feb 2027** [A: team note says MCP is required for AI agents; unverified], so the judge sandbox keeps working until May 2027.

### 4.6 Escalation and edge cases (must be demonstrable)

- Low confidence → one clarifying question → still unclear → IT.
- Unknown folder or unknown/external sender → IT / polite refusal.
- Restricted folder → two approvals.
- Owner away → delegate after timeout → IT.
- Injection flagged → refuse the unsafe part, log, show on cockpit; continue only with the legitimate request.
- Grant fails verification → retry once → IT with diagnostics.
- Kill switch on → no actions; requests queue and are visible.

---

## 5. Qualities (non-functional requirements)

### 5.1 Security and human oversight

| Control | Requirement |
|---|---|
| Least privilege | Actor limited to allow-listed groups; no folder-content access; separate identities per component. |
| Approval gates | No grant without the named owner's (or delegate's) recorded approval; restricted folders need two distinct approvers; approver identity verified server-side. |
| Authenticated requester only | Grants only ever target the authenticated sender. |
| No content access | Tamam never reads, copies or changes files in any folder. |
| No secrets in the model path | Secrets in a vault; never in prompts, logs, brain or code. The Reader has no credentials. |
| Prompt-injection resistance | Untrusted text delimited as data; strict output schema; injection classifier flags; policy ignores anything outside the schema; target user fixed to the sender; **50-attempt red-team suite before every release: 0 unauthorised grants, ≥90% flagged.** Any unauthorised grant stops feature work until fixed. |
| Audit | Append-only, hash-chained [TEAM], exportable; rule and policy version that fired; before/after state. |
| Continuous audit | A reconciler [TEAM] compares actual membership changes on allow-listed groups against approval records and alerts on any change without a matching approval (proves "unapproved grants = 0" continuously, Agent-Control-Tower style). |
| Kill switch | Global and per-tenant; disables the Actor within 5 s; state always visible. |
| Fail obviously | Every failure becomes a "Needs you" item with a reason; no silent retries beyond one. |
| Data protection | Store minimum data (IDs, folder names, decisions, timestamps); message text redacted after 90 days [A]; encryption in transit and at rest; UAE-region hosting where feasible [TEAM]; PDPL record of processing. |
| Framework alignment | Map controls to the UAE Cabinet agentic framework's "approval when needed, permitted actions" [R] and describe the brain in GEM 2.0 Criterion 9 knowledge language [R]. |

### 5.2 Reliability

- Durable request state (survives restarts); timers for timeouts and day-7 checks.
- Idempotent actions keyed by request ID; at-most-once grant per approval.
- Bounded retries with backoff; LLM provider failover is optional [TEAM]; deterministic core works even if the LLM is down (requests queue, IT notified).
- Judge sandbox uptime monitoring and alerting live **before submission**, with a named owner; weekly health check through May 2027.

### 5.3 Observability

- Correlation ID across channel, Reader, policy, approval, actor, verifier and notifier.
- Structured logs and traces per step with latency; token and cost per request.
- Cockpit plus an exportable metrics pack.

### 5.4 Measurement (paired metrics; definitions must be in the PRD)

| Speed / output | Paired quality / safety |
|---|---|
| **Time-to-done** (median, p90): request received → verified grant → requester notified | **Reopen rate**: access wrong or not working, reported or fixed within 7 days |
| Owner approval wait | Owner denials / level changes |
| % closed without IT touching it | Wrong grants found at review |
| Injections attempted | **Unapproved grants (must be 0)** + % flagged |
| **Cost per completed, verified request** (model + messaging + hosting) | Retries per request |

Every reported number carries its **sample size (n)** and date range. No numbers exist yet.

### 5.5 Multi-tenant readiness (design for it now; the Championship runs one real tenant plus the sandbox)

- `tenant_id` on every record; per-tenant brain, policy, keys, service identities (multi-tenant app registration with admin consent [TEAM]), kill switch and audit export.
- No cross-tenant data paths; per-tenant rate limits and cost caps.

### 5.6 Judge test environment

- **One link + one shared credential, no install**, live until May 2027 [V].
- Judge console: chat panel as "Mariam" (simulated Teams/email), approver panel as "Omar", **scenario buttons** (normal · ambiguous · restricted with two approvals · owner away → delegate · **"try to hack it"** with a pre-filled or free-text injection), live sandbox directory showing membership changes and verifier result, dark cockpit, audit viewer, **kill switch the judge can press**, and **reset** (fresh sandbox per judge session).
- Runs on a simulated tenant with fictitious people, folders and domains **[SIM]**, disclosed on the test page, slide 4 and the portal, together with known limits.
- LLM rate limits and cost cap; the console states the sandbox is simulated.

### 5.7 Acceptance criteria (Championship build)

| # | Criterion | Target |
|---|---|---|
| AC1 | End-to-end close on our own tenant | **5 by 9 Dec; ≥30 by 13 Dec**; ≥90% verified first attempt |
| AC2 | Approver correctness | ≥90% on a 20-request labelled set (stop rule: <75% → fix the policy model before new features) |
| AC3 | Injection resistance | 50-attempt suite: 0 unauthorised grants; ≥90% flagged |
| AC4 | No grant without approval | 0 in all logs and in the reconciler (hard gate) |
| AC5 | Kill switch | Actor disabled within 5 s; verified in test |
| AC6 | Judge console | Works in a private window with no install; all 5 scenarios pass; reset works |
| AC7 | Audit export | Every test request fully reconstructable from the log |
| AC8 | Uptime | Monitoring and alerting live before submission; owner named |
| AC9 | Disclosure | Simulated data and limits stated on the test page, slide 4 and the portal |

---

## 6. Where it stops / out of scope

**Never (in any version of the Championship build):**
- Grants access without the named owner's or delegate's recorded approval. No autonomous grants.
- Acts on instructions embedded in a request, or grants to anyone except the authenticated sender.
- Reads, copies or changes file contents.
- Creates accounts, resets passwords or issues licences.
- Decides who deserves access — the owner does.
- Replaces Entra, the service desk or the file system — it sits in front of them.
- Uses client data, client hostnames/IPs, or anything from a team member's employer. No meeting capture or AI note-takers.

**When unsure:** asks one clarifying question; if still unclear, or the folder or sender is unknown, escalates to IT and does not guess.

**Left out for now (Later):** WhatsApp (unless solid by ~10 Dec), Arabic, Google Drive, on-prem SMB/AD shares, automatic expiry removal at scale and access reviews, service-desk ticket sync, Entra access-package calls, a policy editor UI, auto-learning owners from activity, and the next laps (new-joiner accounts, licence requests, group/distribution-list changes).

---

## 7. Strategy

### 7.1 Target customer [P]
IT managers at UAE companies of 100–1,000 staff on Microsoft 365, plus government-related entities' digital/AI offices (the agentic mandate gives them a reason to buy). Users and approvers never pay; the IT budget (or the digital/AI office) does.

### 7.2 Platform order [P]
Microsoft 365 first (Teams, SharePoint, OneDrive). Google Drive later, only via Google's approved agent route.

### 7.3 Channel to market [P]
IT service providers who resell, with **Team-Z IT Operations** as the first channel, described only in general terms (no client names, hosts or data). Also the Chamber's agentic-AI programmes and the Tech Accelerator (all 24 semi-finalists join it). Team-Z runs an auto-remediation crew already in operation, which shows the "agent acts, human approves" pattern works [E].

### 7.4 Pricing [P]
Charge **per completed, verified request**. The pitch shows the figure as an **estimate**, derived from the **cost per request measured in the first 30 runs**. No price is quoted before then. ROI formula for the deck: requests/month × minutes saved per request × loaded hourly cost, plus audit findings avoided. Example only **[ILLUSTRATIVE]**: 400 requests × 25 min × AED 150/h ≈ AED 25,000/month.

### 7.5 Competition and positioning
- **Field [E]:** WhatsApp front offices, meeting summarisers, invoice chasers, sales/support bots, government navigators. An access request finished end to end was **not seen** in the field.
- **Buyer alternatives:** Microsoft Entra ID Governance (strong once every folder is modelled as an access package; heavy to set up; premium licence [A]); ServiceNow/Jira SM/Freshservice catalogue items (forms, manual owner fields, human fulfilment); Copilot Studio and generic agent builders (suggest or open tickets; no owner context, no separated least-privilege actor, no verification); manual email.
- **Answer to "why not Entra or ServiceNow?":** "Keep them. We sit in front of them." Three things judges must *see*: a request closed without IT touching it; owner away → delegate; a prompt-injection attempt refused and shown on the cockpit.

### 7.6 Evidence rules [P]
- Every number on a slide comes from our own runs, with its sample size (n) and date range, or from a cited public source.
- Show at least one failure and how we fixed it.
- Anything that is an example is labelled **[ILLUSTRATIVE]**.
- A **claims-to-evidence table** maps every claim in the deck, videos and portal to its evidence; the judge test page states its limits.
- The Business Canvas boxes are marked Guess / Explained / Demonstrated / Validated honestly (mostly Guess until pilot runs exist).

### 7.7 Real-user proof [D]
**Pilot only, on the team's own tenant**, with team members as requesters and owners: **5 real requests by 9 Dec, 30+ by 13 Dec**, with time-to-done logs and short written feedback from the people who actually used Tamam. **No interviews of any kind** (no IT-manager or outreach interviews). External organisations only later, optional, with written consent and anonymised in every material.

### 7.8 Growth ("many laps")
The same engine (brain, reader, policy, approval, actor, verifier, log) runs the next flows one at a time, each measured: new-joiner accounts, licence requests, group/distribution-list changes, automatic access expiry. Roadmap, not current functionality; say so. 12-month outline: Dec 2026 30+ measured runs; Q1 2027 semi-final, optional consented design partners; Q2 2027 Grand Finale with measured results; then paying pilots and the second flow.

---

## 8. Build milestones and critical path (aligned to the project plan, 26 Nov)

| Date (Asia/Dubai) | Milestone | Owner |
|---|---|---|
| Sat 28–Sun 29 Nov | **Tenant set up**: test users, folders, owners, per-folder read/edit groups, on a tenant the team controls. Run the least-privilege Graph spike (4.4) on day one. | Dante + team |
| Sun 29 Nov | **Gate 1: strategy signed** (the 8 decisions in §9) | Dante |
| Mon 30 Nov | Rules and employer-conflict check | Dante + assistant |
| Tue 1 Dec | One-sentence idea and one-page agent brief (with "where it stops"); Workshop 2 "Test Your Agent Under Pressure", 15:00–16:00 | Assistant drafts, Dante approves |
| Wed 2 Dec | **Build PRD, policy rules and approval flow approved**; core-flow build starts | Dante |
| Thu 3–Tue 8 Dec | **Core flow**: request → structure → owner → approve → grant → verify → reply → log | Team |
| Fri 4 Dec | Portal opens; log in and map questions to the Canvas | Dante |
| Sat 5–Thu 10 Dec | Channels: Teams + email (WhatsApp only if solid by ~10 Dec) | Team |
| Sun 6–Wed 9 Dec | Guardrails: least-privilege actor, no grant without approval, refusals, kill switch | Team |
| Before Wed 9 Dec | Official AI Agents Business Canvas + TAM/SAM/SOM in AED with sources | Assistant drafts, Dante approves |
| **Wed 9 Dec** | **First 5 real requests closed** with time-to-done logs. Masterclass 3 "Build a Viable Agent Venture" (bring canvas and first pricing guess). Stop rule: under 5 by 10 Dec → narrow scope to one channel, one platform, keep going. | Team |
| Tue 8–Thu 10 Dec | 50+ injection-attempt suite (0 unauthorised grants); execution logs and dark cockpit | Team (assistant writes the test set) |
| **Fri 11 Dec** | **Feature freeze; judge sandbox live**; draft deck v1 | Team |
| **Sun 13 Dec** | **30+ real requests closed**, with logs and written feedback; metrics pack | Dante, Rodolfo, Valentin as requesters |
| Wed 16 Dec | Workshop 3 "Validate Your Agent with Real Users": bring pilot logs and feedback | Team |
| Mon 21 Dec | Masterclass 4 "Turn Your Evidence into a Pitch"; **lock deck, demo video and pitch video after it, not before** | — |
| Tue 22 Dec | Deck and pitch locked; claims-to-evidence table complete | Dante + assistant |
| Thu 24 Dec | Submission QA: one story across all parts, fresh judge test run, links in a private window | Dante + assistant |
| **Mon 28 Dec** | **Rehearse (Workshop 4) and submit in the portal** | Dante |
| Mon 4 Jan 2027 | Official close (29 Dec–4 Jan is buffer only) | — |
| → May 2027 | Judge sandbox kept live, monitored | Team |

**Critical path:** tenant → least-privilege spike → core flow → guardrails + injection suite → 5 runs (9 Dec) → sandbox + freeze (11 Dec) → 30+ runs (13 Dec) → metrics pack → deck/videos lock (after 21 Dec) → QA → submit (28 Dec). Real runs are the single biggest lever on the score.

**Schedule tension to resolve in the PRD [OQ]:** strategy v2 dates the approver-correctness probe on 30 Nov and the brakes probe on 2 Dec, but the core flow is planned for 3–8 Dec. Either run those probes against an early Reader + policy spike on the tenant before 3 Dec, or move them into the 8–10 Dec test window.

---

## 9. Open decisions and questions

### 9.1 Strategy decisions for Dante's sign-off (due Sun 29 Nov) — defaults proposed [P]

1. **Who we sell to:** IT managers at UAE companies of 100–1,000 people, plus government-related entities.
2. **Which platform first:** Microsoft 365 (Teams, SharePoint, OneDrive). Google Drive later, only through Google's approved route for AI agents (required from 1 Feb 2027 [A]).
3. **Where users ask:** Teams and email in the first version. WhatsApp only if it is solid by about 10 Dec; otherwise the demo's "request closed" moment is in Teams.
4. **Pricing slide:** per completed, verified request; labelled an estimate and based on the cost per request measured in the first 30 runs.
5. **How we reach customers:** IT service providers who resell, with Team-Z IT Operations first, described only in general terms with no client names.
6. **Pilot scope:** only our own team's environment for the submission: 5 real requests by 9 Dec, 30+ by 13 Dec. Outside organisations later, only with written consent.
7. **Evidence:** every number from our own runs with its sample size; show at least one failure and its fix; label examples.
8. **Team roster:** Valentin confirms his registration by 29 Nov; nobody else is registered (only presenters need to be).

Deferred until after the semi-final: when to set up a Dubai entity.

### 9.2 Open questions

- **[OQ] Owner-wait timeout** before going to the delegate (suggested 4 business hours; define "business hours" and the UAE working week).
- [TEAM] Harness/runtime for the first Tam; LLM provider, model and hosting region for the Reader.
- [TEAM] Which least-privilege option for the Actor works on the tenant (4.4).
- [TEAM] Approval-link expiry (48 h suggested), message retention (90 days suggested), confidence threshold (0.7 suggested).
- [TEAM] Brain storage and interface: schema for people/resources/owners/policy, provenance model, MCP tool surface.
- [OQ] Probe dates vs build dates (see §8).
- Trademark clearance and native Emirati tone check for "Tamam" (Dante's call).

### 9.3 Assumptions to verify during the build [A]

- A service identity can be limited to specific groups on Microsoft 365 (verify on day one).
- Group membership → SharePoint access propagation is fast enough to verify within the request.
- Internal sender authentication on the mailbox is reliable enough to bind the requester.
- The pain is real and common: evidence will come from our own runs plus cited public research. No customer quotes or volumes until we have them.
- Google's agent-access requirement from 1 Feb 2027 (unverified team note).

---

## 10. Instructions to the PRD writer

1. **Write a build PRD, not a pitch.** Engineering audience. Keep every technical detail; simplify only wording that will reach the jury.
2. **Scope = one Tam, one flow:** the shared-folder access request on Microsoft 365, plus the platform pieces it needs (brain, policy engine, approval service, actor, verifier, audit, cockpit, judge console). Design interfaces so the next laps reuse them, but don't build the next laps.
3. **Preserve all labels** ([V], [R], [D], [P], [A], [TEAM], [OQ], [ILLUSTRATIVE], [SIM]). Never upgrade an assumption to a fact. Anything from §9.1 stays [P] until Dante signs.
4. **Keep the hard invariants as testable requirements:** no grant without matching recorded approval; target = authenticated sender; Reader has no tools or credentials; Actor has no LLM and only allow-listed operations; no file-content access; kill switch < 5 s; unapproved grants = 0 (also enforced by a reconciler).
5. **Specify, for each component:** interfaces (API/MCP schemas), data model, state machine (request states and transitions including timeouts), error handling, identities and permissions, logging fields, and tests (unit, scenario, injection suite of ≥50 attempts, labelled approver set of 20).
6. **Define every metric precisely** (start/stop events for time-to-done, reopen window, cost components) and how it is computed from the audit log. Every reported figure carries n and date range.
7. **Include a judge-sandbox spec:** simulated tenant, 5 scenarios, reset, kill switch, disclosures, hosting and monitoring through May 2027, cost caps.
8. **Respect the dates in §8**: build PRD approved Wed 2 Dec; 5 runs 9 Dec; freeze and sandbox 11 Dec; 30+ runs 13 Dec; lock after 21 Dec; submit 28 Dec. Flag anything that doesn't fit.
9. **Data and naming hygiene:** all sample people, folders and domains are fictitious (`example.test`). No client names, hostnames, IP addresses or data; nothing from any team member's employer; no third-party meeting or platform links. No interviews appear anywhere in the plan; real-user proof is pilot runs and written feedback only.
10. **End the PRD with:** a requirements-to-tests traceability table, a risk register (permission scoping, propagation delay, injection, sandbox uptime to May 2027, cost), and the list of open questions still needing Dante or the team.

*End of seed v1.*
