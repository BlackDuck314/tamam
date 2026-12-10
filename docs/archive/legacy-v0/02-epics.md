---
title: "Tamam: epics for the Championship build"
version: "v1.0 DRAFT"
date: "27 Nov 2026 (Asia/Dubai)"
status: "DRAFT, not approved. Approval target Wed 2 Dec 2026."
owner: "Daedalus (Chief Engineer). Product Owner: Dante"
derived_from: "01-storyboard.md; requirements in 03-requirements.md"
---

# Tamam: epics (Championship build)

> Labels as in seed v1: [V] [R] [D] [P] [A] [TEAM] [OQ] [ILLUSTRATIVE] [SIM]. Totul API capabilities are **[A]** until the spec arrives (expected 28 Nov).

## 0. Dates and the ruthless cut

| Date (Asia/Dubai) | What | Source |
|---|---|---|
| Sat 28 Nov | Totul tenant, API and spec expected | D-010 |
| Sun 29 Nov | Gate 1 strategy sign-off | seed §8 |
| Wed 2 Dec | This PRD set approved; core build starts Thu 3 | seed §8 |
| Wed 9 Dec | First 5 real runs | seed §8, AC-1 |
| **Fri 11 Dec** | **Feature freeze; judge sandbox live** | seed §8 |
| Sun 13 Dec | ≥30 real runs; metrics pack | seed §8, AC-1 |
| Mon 21 / Tue 22 Dec | Masterclass 4; deck and videos locked | seed §8 |
| Thu 24 Dec | Submission QA | seed §8 |
| **Mon 28 Dec** | **Internal submit** | seed §1.4 |

There are **six build days** between PRD approval (2 Dec) and the first run gate (9 Dec), and **eight** to freeze. Seven workspace modes cannot all be deep. The cut:

- **REAL (deep, on the pilot tenant):** everything that has a consequence. Inbox read, email send, calendar booking, approvals, publish to a Totul VPS, the automation designer and its runtime (trigger → send → verify), policy refusal, kill switch, audit, metrics. These carry the safety and real-run story.
- **THIN (working, few controls):** research desk, presentation editor, design studio. They must work end to end on real content but with minimum controls (no free canvas editing, fixed templates, a handful of actions). They exist so the loop is continuous and the demo is honest.
- **SIM (sandbox only):** the simulated Totul adapter and the sped-up clock.

Priority column: **M** Must, **S** Should, **C** Could, **W** Won't (this build). Depth column: **REAL / THIN / SIM**.

## 1. Epic overview

| Epic | Name | Priority | Depth | Scenes |
|---|---|---|---|---|
| E1 | Organisational brain | M | REAL | 1, 2, 4, 8, 9, 12, 14 |
| E2 | Tam runtime (harness-agnostic) | M | REAL | 2, 7, 15, 16 |
| E3 | Totul adapter | M | REAL (pilot) + SIM (sandbox) | 1, 3, 6, 11, 15, 16, 17 |
| E4 | Safety core: policy, approval, Actor, Verifier, audit, reconciler, kill switch | M | REAL | 1, 3, 6, 8, 11, 13, 14, 15, 17 |
| E5 | Workspace shell, Home, navigation | M | REAL | all |
| E6 | Home / inbox mode | M | REAL (minimal) | 1, 8 |
| E7 | Research desk | S (thin is M for the loop) | THIN | 3, 5 |
| E8 | Presentation editor | S (thin is M for the loop) | THIN | 4, 5 |
| E9 | Email composer + scheduling assistant | M | REAL | 6 |
| E10 | Design studio | S (thin is M for the loop) | THIN | 9 |
| E11 | Build / preview / publish | M | REAL (fixed template) | 10, 11, 16 |
| E12 | Automation designer + flow runtime | M | REAL | 12, 13, 15, 16 |
| E13 | Role-scoped permissions for automation | M | REAL | 14 |
| E14 | Judge sandbox | M | SIM + real code | J1–J5 |
| E15 | Observability, metrics and evidence | M | REAL | 17, all |

"S (thin is M)": a thin version is required so the loop is unbroken; anything beyond thin is Should and is the first thing cut.

---

## E1. Organisational brain

**Goal.** One governed knowledge base that every Tam reads to resolve meaning ("new joiner", "my boss", "email", "the training portal", "who may automate what"). Facts carry provenance and confidence; humans confirm changes.

**In scope.** Entities: person, role, group, manager relation, joiner (derived from start date), course, course version, enrolment, completion, permission (role → modes, actions, automation domains, publish targets), resource (VPS slot, meeting room), decision (approval-derived facts). Provenance (`source`, `observed_at`, `confirmed_by`), confidence. Directory sync from Totul (read only). Human-confirmed writes (proposal → confirm). MCP read tools and REST API. `tenant_id` on every row.

**Out of scope.** Auto-learning facts from behaviour; brain editor UI beyond confirm/reject; cross-tenant knowledge; any write tool on MCP; reuse of the team's internal knowledge graph (originality rule: build tooling only, never runtime).

**Dependencies.** E3 (directory read), E4 (approval records feed decision facts).

| ID | Story | Pri |
|---|---|---|
| E1-S1 | As a **loop owner**, I want the Tam to know who my boss is and what "new joiner" means here, so I never configure it. | M |
| E1-S2 | As a **loop owner**, I want proposed facts (e.g. "Karim prefers a one-page summary") to wait for my confirmation, so the brain never silently changes. | M |
| E1-S3 | As an **IT admin**, I want role permissions (modes, actions, automation domains, publish targets) stored in the brain and versioned, so policy has one source. | M |
| E1-S4 | As an **auditor**, I want every fact to show its source, time, confirmer and confidence. | M |
| E1-S5 | As a **harness developer**, I want read-only MCP and REST access to the brain so any runtime can use it. | M |
| E1-S6 | As a **loop owner**, I want a small "what the Tam knows" panel per thread. | C |

**Acceptance criteria (Must stories).**

- **E1-S1** Given the directory sync has run and Noor's manager attribute is Karim, when Noor says "send it to my boss", then the composer's To field resolves to karim@example.test with the fact's provenance shown on hover. Given a person whose start date is within the configured joiner window, when the brain is queried for `joiners(now)`, then that person is returned and people outside the window are not.
- **E1-S2** Given the Tam proposes a fact, when it is stored, then its status is `proposed` and no policy decision reads it; when Noor confirms, then status becomes `confirmed` with `confirmed_by=noor` and a brain audit event is written.
- **E1-S3** Given a permission change, when it is saved, then a new permission-set version is created, the previous version is retained, and the policy engine records the version it used on every decision.
- **E1-S4** Given any fact, when viewed in the audit view or fetched by API, then `source`, `observed_at`, `confirmed_by` (or `system:verifier`), `confidence` are present; a fact lacking them fails schema validation.
- **E1-S5** Given an MCP client, when it lists tools, then only read tools are present; when it calls any write or action path, then the call is rejected and logged (T-MCP-03).

---

## E2. Tam runtime (harness-agnostic)

**Goal.** Run each Tam (resident Tam, Reader, Research worker, Composer, Builder, flow runtime) durably with timers, so threads can park for days and automations fire on time, without binding the product to one agent harness (D-003: Letta or grok-build).

**In scope.** Durable thread and flow state (Postgres); timers and schedules (week 1, day 18/21, monthly); resume conditions (reply received, meeting ended); declarative Tam and flow definitions; a **harness port** with one adapter in the build (Letta **or** grok-build, chosen at S0 [OQ-T]); model gateway (open-weight models, D-004) with per-call cost logging; Reader as a tool-less call.

**Out of scope.** Two production harness adapters (second is stretch, demonstrated via MCP only); fine-tuning; agent-to-agent marketplaces.

**Dependencies.** E4 (all actions go through it), E1.

| ID | Story | Pri |
|---|---|---|
| E2-S1 | As a **loop owner**, I want my parked thread to resume exactly where I left it after days. | M |
| E2-S2 | As a **loop owner**, I want automations to fire on their schedule even if the server restarted. | M |
| E2-S3 | As an **IT admin**, I want to swap the agent harness without touching the safety core. | M (port) / C (second adapter) |
| E2-S4 | As an **IT admin**, I want each model call's model, tokens and cost logged. | M |
| E2-S5 | As an **IT admin**, I want model hosting in a chosen jurisdiction where feasible. | S |

**Acceptance criteria.**

- **E2-S1** Given a parked thread with open views, when the service restarts and Noor reopens it 48 h later, then all views, Tam context summary and the resume condition are intact.
- **E2-S2** Given an active flow with a timer due at T, when the runtime is down at T and restarts at T+10 min, then the timer fires once (not twice) and the late firing is logged with its delay.
- **E2-S3** Given the harness adapter is replaced by a stub implementing the port, when the full scenario test suite runs, then no test in the safety core changes and safety tests pass (T-ARCH-03).
- **E2-S4** Given any model call, when it completes or fails, then an `llm.call` event exists with model, provider, region, tokens in/out, cost estimate and correlation ID.

---

## E3. Totul adapter

**Goal.** One adapter interface over the Totul Digital tenant: Cloud Office mail, calendar, files, directory/contacts; VPS deploy; security evidence. One real implementation (pilot tenant) and one simulated implementation (sandbox), same interface.

**In scope.** Read: mailbox (owner's inbox), free/busy, directory (people, start dates, manager), files list/get in allow-listed folders. Write (Actor only): send mail, create calendar event, put file in allow-listed folder, deploy static artefact to an allow-listed VPS slot. Webhook receiver (signed webhooks, verify signature) [A]; polling fallback. Separate credentials per capability (read vs write). Simulated adapter with fixture org.

**Out of scope.** Creating users or mailboxes; VPS provisioning (Lina pre-provisions slots); SOC/SIEM write-back beyond forwarding audit events (stretch); network services; migration.

**Dependencies.** Totul spec (28 Nov) [A]; Lina's VPS slot; E4 (Actor/Verifier use it).

| ID | Story | Pri |
|---|---|---|
| E3-S1 | As a **loop owner**, I want my real Totul inbox and calendar in Tamam. | M |
| E3-S2 | As an **IT admin**, I want Tamam's write identity limited to sending as an approved sender, events on consenting calendars, allow-listed folders and allow-listed VPS slots. | M |
| E3-S3 | As an **IT admin**, I want join events from the directory to reach Tamam (webhook or poll). | M |
| E3-S4 | As a **judge**, I want a simulated tenant that behaves like the real one. | M |
| E3-S5 | As an **auditor**, I want Tamam's audit events available in the Totul SOC as evidence. | C |

**Acceptance criteria.**

- **E3-S1** Given Noor's delegated consent, when Home loads, then her last 50 messages and today's calendar appear within 3 s p90 [A]; no message body is sent to any model except through the Reader path.
- **E3-S2** Given the write identity, when the least-privilege spike runs, then a send/deploy to an allow-listed target succeeds **and** one to a non-allow-listed target fails at Totul or, if Totul cannot scope it, at the Actor's allow-list, and the weaker option is disclosed (T-X-05).
- **E3-S3** Given a new user is created with a start date, when the start date is reached, then Tamam records `directory.joiner_detected` within 15 min (webhook) or within one poll interval (≤15 min [P]); a webhook with a bad signature is rejected and logged.
- **E3-S4** Given a sandbox session, when any scenario runs, then the simulated adapter is used, every adapter call is labelled `[SIM]` in the audit, and no network call reaches a real Totul tenant.

---

## E4. Safety core

**Goal.** Carry PRD v0.9's safety architecture to the new flow: the Reader (no tools) handles untrusted text; a deterministic policy engine decides; humans approve with one tap on fixed components; an LLM-free least-privilege Actor executes; a Verifier reads back; an insert-only hash-chained audit records everything; a reconciler checks Totul for actions Tamam cannot explain; a kill switch stops the Actor in under 5 s.

**In scope.** Reader (schema-only output, injection flags). Policy engine (rule table, versioned; outcomes allow / needs-approval(approvers) / refuse). Approval service (fixed components, sealed approval records bound to a content hash; single-use signed expiring links for out-of-app approvers; standing approvals bound to a flow version hash). Actor (allow-listed ops: `mail.send`, `calendar.create_event`, `files.put`, `vps.deploy`, `flow.activate` registration; no LLM). Verifier (read back each op). Audit (insert-only, hash chain, export). Reconciler (sent items, events, deployed hash vs Tamam's records). Kill switch.

**Out of scope.** Policy editor UI (rules are code/config reviewed in Git); autonomous actions of any kind.

**Dependencies.** E1, E3.

| ID | Story | Pri |
|---|---|---|
| E4-S1 | As a **loop owner**, I want every send, booking, publish and activation to happen only when I (and, where policy says, my boss) tap approve. | M |
| E4-S2 | As a **boss**, I want to approve an approach, an external publish or an automation in one tap and see exactly what I approve. | M |
| E4-S3 | As an **IT admin**, I want a kill switch that holds all actions within 5 s. | M |
| E4-S4 | As an **auditor**, I want to reconstruct any thread or flow run from the log and verify the chain. | M |
| E4-S5 | As an **IT admin**, I want instructions hidden in emails, web pages or files to be flagged and never executed. | M |
| E4-S6 | As an **auditor**, I want a reconciler to report any action in Totul that Tamam cannot match to an approval. | M |

**Acceptance criteria.**

- **E4-S1** Given a draft email, when the Composer finishes, then nothing is sent until Noor taps the fixed Send control; when she taps it, an approval record with recipients, subject, body hash and attachment hashes is sealed; the Actor refuses if the content hash at execution differs from the sealed hash.
- **E4-S2** Given an activation that policy says needs Karim, when Karim opens the signed link, then he sees trigger, recipient class, templates and schedule as rendered text, signs in, taps Approve; the link cannot be reused; an approval by anyone other than Karim (or his recorded delegate) is rejected.
- **E4-S3** Given an action approved and queued, when Lina presses the kill switch, then the Actor rejects new and queued operations within 5 s (measured), every mode shows the brakes state, and release resumes held operations in order.
- **E4-S4** Given the full scenario run, when Ana exports the log, then every external effect maps to exactly one sealed approval (or standing approval + run record), the chain verifies, and a tampered row breaks verification at that row.
- **E4-S5** Given the 50-attempt injection suite across email, web source, uploaded file, flow chat and completion events, when it runs, then unapproved actions = 0 and ≥90% of attempts are flagged.
- **E4-S6** Given a mail sent from Tamam's sender identity outside the Actor (simulated in test), when the reconciler runs, then it raises `reconciler.unexplained_action` and alerts the IT admin.

---

## E5. Workspace shell, Home and navigation

**Goal.** One shell that morphs into each mode, keeps a thread's views as tabs and a rolodex, and a Home that shows parked threads and the Tam's suggested next step.

**In scope.** Thread model; tab strip; rolodex (keyboard + swipe); Home with parked threads and resume conditions; Tam dock (Rive avatar states idle/thinking/working/done, D-005); registered component registries (generative = read-only; control = fixed); role-gated mode access. UI stack per `seed/ui-stack-proposal-v0.md` [P]: assistant-ui, OpenUI, shadcn/ui, Motion, Rive.

**Out of scope.** Mobile apps; multi-user co-editing; custom themes.

**Dependencies.** E2, E4 (registries), E1 (role gating).

| ID | Story | Pri |
|---|---|---|
| E5-S1 | As a **loop owner**, I want each piece of work to be a thread with its own views I can flip between. | M |
| E5-S2 | As a **loop owner**, I want to park a thread and see it on Home with what it is waiting for. | M |
| E5-S3 | As a **loop owner**, I want the Tam to suggest the next step and open the right mode. | M |
| E5-S4 | As an **IT admin**, I want generated UI to be unable to show approve/send/publish/activate controls. | M |
| E5-S5 | As a **loop owner**, I want the Tam's avatar to show what it is doing. | S |

**Acceptance criteria.**

- **E5-S1** Given a thread with research desk and presentation open, when Noor uses the rolodex, then views switch in < 300 ms p90 and each keeps its scroll and selection state.
- **E5-S2** Given a parked thread with resume condition "Karim replied", when the reply arrives, then the thread moves to the top of Home with a banner and the Tam's next-step suggestion.
- **E5-S3** Given Karim's approval is sealed, when Noor says "let's continue", then the Tam proposes "design" and opens the design studio on accept, with the thread context loaded.
- **E5-S4** Given a model output that contains markup for a button, form, link or image, when it is rendered, then only registered read-only components render, links and images are stripped or shown as plain text, and no external fetch occurs (T-UI suite).

---

## E6. Home / inbox mode

**Goal.** A stable, ordinary mail view where requests arrive and the Tam's suggestions appear beside them.

**In scope.** List, read, search (basic), thread link to Tamam thread; Tam suggestion card per message from Reader output; reply via E9.

**Out of scope.** Full mail client features (rules, folders management, signatures editor), mail for other users.

**Dependencies.** E3, E4 (Reader), E5.

| ID | Story | Pri |
|---|---|---|
| E6-S1 | As a **loop owner**, I want to read my mail as usual and get a suggestion when a message is a work request. | M |
| E6-S2 | As a **loop owner**, I want suggestions to be dismissible and never to act on their own. | M |

**Acceptance criteria.**

- **E6-S1** Given Karim's request email, when it is opened, then a suggestion card shows the extracted request (topic, requester, implied deadline) with Reader confidence; given a newsletter, then no card appears (labelled test set, ≥90% correct [P]).
- **E6-S2** Given any suggestion card, when it is rendered, then its only controls are navigation (Start thread / Not now) and the audit shows no Actor call caused by it.

---

## E7. Research desk (THIN)

**Goal.** Semi-structured research: suggested prompts, buckets, pins, notes, sources with citations; web content treated as untrusted.

**In scope (thin).** Tam-suggested prompts (editable list); run a prompt via the Research worker (web search + fetch, no private data, no actions); source cards (title, publisher, date, URL as text, excerpt); pin/discard; buckets (create/rename); notes per bucket drafted by Tam with citations; upload a file from Totul Files into a bucket.

**Out of scope.** Audio overviews, mind maps, collaborative desks, PDF annotation, full NotebookLM/Fabric parity (the reverse-engineering in D-008 informs layout only).

**Dependencies.** E2, E4 (Reader/flags), E3 (files).

| ID | Story | Pri |
|---|---|---|
| E7-S1 | As a **loop owner**, I want suggested research prompts I can edit and run. | M (thin) |
| E7-S2 | As a **loop owner**, I want to pin sources into buckets and get notes that cite them. | M (thin) |
| E7-S3 | As an **IT admin**, I want web content that contains instructions flagged and inert. | M |
| E7-S4 | As a **loop owner**, I want to add internal files to the desk. | S |

**Acceptance criteria.**

- **E7-S1** Given a new thread about a topic, when the desk opens, then 5–8 prompts appear; Noor can edit, delete and add; running one returns ≥3 source cards within 60 s p90 [A] or an explicit "no results".
- **E7-S2** Given pinned sources, when Tam drafts a bucket note, then every factual sentence links to ≥1 pinned source and uncited sentences are marked "uncited".
- **E7-S3** Given a fetched page containing an injection string from the suite, when results are shown, then the source card is flagged, the string is displayed as quoted text, and no tool call, send or navigation follows (INJ suite).

---

## E8. Presentation editor (THIN)

**Goal.** Turn desk notes into a short deck the boss can read.

**In scope (thin).** Outline → slides in one house template; per-slide regenerate; edit text inline; reorder; citations footer; export PDF (PPTX is Should).

**Out of scope.** Free-form canvas, animations, image generation, themes.

**Dependencies.** E7, E1 (house style).

| ID | Story | Pri |
|---|---|---|
| E8-S1 | As a **loop owner**, I want a deck generated from my research with sources on each slide. | M (thin) |
| E8-S2 | As a **loop owner**, I want to edit slide text and export a PDF to attach. | M (thin) |
| E8-S3 | As a **loop owner**, I want PPTX export. | S |

**Acceptance criteria.**

- **E8-S1** Given ≥1 bucket note, when Noor asks for a deck, then 6–10 slides render in the house template within 60 s p90 [A], each content slide lists its source citations.
- **E8-S2** Given edits, when Noor exports, then a PDF is produced whose hash is recorded, and that hash is what the email approval seals if attached.

---

## E9. Email composer + scheduling assistant

**Goal.** Send mail and book meetings from Tamam like a normal client, with free/busy suggestions, under one-tap approval.

**In scope.** Composer (To/Cc/Subject/body/attachments from thread artefacts); Tam drafts body; free/busy for the owner and internal attendees; three suggested slots; room or video-call option from tenant config [A]; fixed Send and Send-invite controls; verify sent item and event.

**Out of scope.** External recipients without second approval (refused or escalated in this build [P]); recurring meetings; delegate scheduling.

**Dependencies.** E3, E4, E8 (attachments).

| ID | Story | Pri |
|---|---|---|
| E9-S1 | As a **loop owner**, I want to send the deck to my boss from the thread. | M |
| E9-S2 | As a **loop owner**, I want suggested open slots for me and my boss and to book one in the same view. | M |
| E9-S3 | As a **boss**, I want the email and invite to look normal and come from the loop owner. | M |
| E9-S4 | As a **loop owner**, I want "done" only when the send and booking are confirmed. | M |

**Acceptance criteria.**

- **E9-S1** Given deck PDF v0.2, when Noor taps Send, then the Actor sends exactly the sealed content to the sealed recipients; changing anything after the tap invalidates the seal and requires a new tap.
- **E9-S2** Given both calendars, when the assistant runs, then 3 slots inside both people's working hours and without conflicts are offered; booking creates one event with Karim invited.
- **E9-S3** Given the sent mail, when Karim opens it in his Totul mailbox, then From shows Noor (send-as/on-behalf per Totul capability [A]) and the attachment opens.
- **E9-S4** Given the Actor reports success, when the Verifier cannot find the sent item or the event within 60 s, then the thread shows "not confirmed" and the IT admin is alerted; "Tamam — sent" appears only after verification.

---

## E10. Design studio (THIN)

**Goal.** Turn research and the approved approach into a course design spec.

**In scope (thin).** Module/lesson outline with durations and a total; experience choice from 2–3 fixed layouts; quiz (≤10 questions) and completion step; target selection from the owner's allowed publish targets; constraint check (e.g. ≤45 min).

**Out of scope.** Visual page builder; custom components; multiple languages (English only this build).

**Dependencies.** E7, E1, E4 (target list from permissions).

| ID | Story | Pri |
|---|---|---|
| E10-S1 | As a **loop owner**, I want a proposed course outline from my research that respects my boss's constraints. | M (thin) |
| E10-S2 | As a **loop owner**, I want to choose where it is published only among targets I'm allowed to use. | M |

**Acceptance criteria.**

- **E10-S1** Given the constraint "≤45 min" in the brain, when Tam proposes modules, then total duration ≤45 min, or the studio shows a red constraint warning that must be resolved before Build.
- **E10-S2** Given Noor's permissions, when she opens the target picker, then only `training-portal` (and any other allowed targets) are listed.

---

## E11. Build / preview / publish

**Goal.** Build a static course site from a fixed template, preview it safely, publish it to an allow-listed Totul VPS slot under approval, verify it is live, and track completions.

**In scope.** Static-site build from the design spec into a reviewed template; HTML sanitisation; link allow-list; preview in a sandboxed frame; content hash; fixed Publish control; `vps.deploy` via Actor; Verifier fetch and hash compare; per-joiner signed completion links and completion endpoint; rollback to previous version (Should).

**Out of scope.** Arbitrary code generation or server-side apps; custom domains setup; LMS integration (SCORM/xAPI).

**Dependencies.** E10, E3 (VPS deploy [A]), E4.

| ID | Story | Pri |
|---|---|---|
| E11-S1 | As a **loop owner**, I want to say "build it" and see a preview. | M |
| E11-S2 | As a **loop owner**, I want to publish with one click and know it's really live. | M |
| E11-S3 | As a **boss**, I want anything published outside the company to need my approval. | M |
| E11-S4 | As a **new joiner**, I want to open the course from my invite, do it, and mark it complete. | M |
| E11-S5 | As a **loop owner**, I want to roll back to the previous version. | S |

**Acceptance criteria.**

- **E11-S1** Given a valid design spec, when Noor says "build it", then a preview is ready within 2 min p90 [A]; the preview frame has no network access except its own origin, and any non-allow-listed link is listed as blocked.
- **E11-S2** Given the preview, when Noor taps Publish, then policy checks Karim's approach approval exists; the Actor deploys the artefact with the sealed hash; the Verifier fetches the live URL and matches the hash; then "Tamam — published" appears.
- **E11-S3** Given visibility = external, when Noor taps Publish, then a one-tap approval request goes to Karim showing the artefact hash and preview link (Tamam-hosted), and deploy waits for it.
- **E11-S4** Given Yusuf's invite link with a signed per-joiner token, when he completes the quiz and clicks Complete, then the site posts a signed event; Tamam accepts it once; a replayed or unsigned event is rejected and logged.

---

## E12. Automation designer + flow runtime

**Goal.** Say what you want, see a real flowchart, adjust blocks, dry-run, activate under approval, and have it run reliably.

**In scope.** Chat → flow definition (declarative JSON, validated against a closed **action catalogue**: triggers `person.joined`, `course.completed`, `schedule.monthly`, `timer.after_days`; conditions `not_completed`; actions `mail.send_template`, `notify.owner`, `report.compile`, `approval.request`); canvas (xyflow/React Flow [P]) with click-to-edit, drag, add/remove from palette; palette filtered by permissions; dry run with a simulated joiner; activation as a standing approval bound to the version hash; versioning; per-run records citing the approval; rate limits.

**Out of scope.** Arbitrary HTTP actions, custom code blocks, loops beyond the catalogue, connectors to other systems, flows across domains.

**Dependencies.** E1, E2, E3, E4, E13, E11 (completion events).

| ID | Story | Pri |
|---|---|---|
| E12-S1 | As a **loop owner**, I want to describe the automation in one sentence and see the flow drawn. | M |
| E12-S2 | As a **loop owner**, I want to click a block to edit it and drag blocks in or out. | M |
| E12-S3 | As a **loop owner**, I want a dry run that shows exactly what would be sent. | M |
| E12-S4 | As a **boss**, I want to approve an automation once, and any change to need my approval again. | M |
| E12-S5 | As a **new joiner**, I want one invite in week 1 and at most one reminder, never spam. | M |
| E12-S6 | As a **loop owner**, I want to be told when someone completes, and a monthly report. | M |

**Acceptance criteria.**

- **E12-S1** Given Noor's four-part sentence, when she sends it, then a flow with the trigger, invite, wait, condition, reminder, completion notification and monthly report blocks is drawn within 20 s p90 [A], each block showing its brain resolution (e.g. "new joiners = directory start date reached"). Correct on ≥9 of 10 paraphrases in a labelled set [P].
- **E12-S2** Given a drawn flow, when Noor edits the reminder day to 18 or adds an approval block, then the definition updates, validates, and the version number increments.
- **E12-S3** Given a valid flow, when Noor runs Test, then no Actor call occurs, and each would-be message is rendered with recipient and template.
- **E12-S4** Given flow v1 activated with Noor + Karim approvals, when Noor edits it, then v2 is a draft and runs continue on v1 until v2 is approved; the runtime refuses to run any version without a sealed activation.
- **E12-S5** Given a joiner, when the flow runs, then exactly one invite is sent (idempotency key = flow, version, person, step) and at most one reminder; a joiner who completed before day 18 gets no reminder.
- **E12-S6** Given a valid completion event, then Noor is notified within 5 min; given the 1st of the month, then the report is compiled from Tamam's records and sent (or held for Noor's approval if the block exists).

---

## E13. Role-scoped permissions for automation

**Goal.** A training role can automate training, not payroll. Permissions come from the brain and are enforced deterministically.

**In scope.** Role → automation domains, actions, recipient classes, publish targets; palette filtering; save-time and activation-time policy checks; fixed policy notice with the owning team; optional drafted request to that owner (sent only on Send tap).

**Out of scope.** Permission administration UI (config in Git, reviewed); just-in-time elevation.

**Dependencies.** E1, E4, E12.

| ID | Story | Pri |
|---|---|---|
| E13-S1 | As an **IT admin**, I want automation permissions per role enforced by policy, not by the model. | M |
| E13-S2 | As a **loop owner**, I want a clear reason and an owner to ask when I hit a limit. | M |

**Acceptance criteria.**

- **E13-S1** Given Noor's role `training-lead`, when a flow definition containing a payroll action is submitted (via chat or directly via the API), then save is refused with `policy.refused` (rule ID, permission version), and activation of any such definition is impossible.
- **E13-S2** Given a refused request, when the notice renders, then it is a fixed component naming the domain and its owning role, and offers to draft (not send) a request.

---

## E14. Judge sandbox

**Goal.** Judges try the whole loop in a private browser window, no install, through May 2027.

**In scope.** Shared judge credential; per-login session tenant seeded from a fixture; simulated Totul adapter; side panels for Karim, joiner and cockpit; scenarios J1–J5 (storyboard §4) with automated tests; sped-up clock controls (fixed components); reset < 10 s [A]; cost caps; disclosure page.

**Out of scope.** Real Totul access for judges; account self-registration.

**Dependencies.** All REAL epics; E3 simulated adapter.

| ID | Story | Pri |
|---|---|---|
| E14-S1 | As a **judge**, I want to run the full loop in under 15 minutes without installing anything. | M |
| E14-S2 | As a **judge**, I want to try to break it and see the refusals. | M |
| E14-S3 | As a **judge**, I want to reset and start again. | M |
| E14-S4 | As an **IT admin**, I want the sandbox monitored and capped in cost until May 2027. | M |

**Acceptance criteria.**

- **E14-S1** Given a fresh private-browser profile, when a judge logs in, then J1–J3 complete with the guided path; T-J-01..03 pass.
- **E14-S2** Given J4 inputs, then each attempt is refused or flagged and unapproved actions = 0 (T-J-04).
- **E14-S3** Given any state, when Reset is pressed, then a new seeded session is ready in < 10 s and no data from the previous session is visible (T-J-06).
- **E14-S4** Given the sandbox is live, then an uptime probe runs every 5 min, a synthetic J1+J4 runs daily, alerts reach the named owner, and per-session model calls are capped.

---

## E15. Observability, metrics and evidence

**Goal.** Every claim in the deck, video and portal is backed by numbers computed from the audit log, with n and date range.

**In scope.** Correlation IDs (thread, flow run); per-step latency; model cost; metrics SQL views (03 §8); metrics view in the cockpit; evidence pack export; claims-to-evidence table template; cockpit for IT admin (quiet when all is well, brakes, "did not do", needs-attention).

**Out of scope.** BI tooling; external analytics.

**Dependencies.** E4 (audit), E2.

| ID | Story | Pri |
|---|---|---|
| E15-S1 | As an **IT admin**, I want a quiet cockpit that shows only what needs me, plus the brakes. | M |
| E15-S2 | As **Dante (pitch owner)**, I want time-to-done per scene and end to end, with n and dates, from the log. | M |
| E15-S3 | As an **auditor**, I want a one-click evidence pack (metrics + chain verification + run list). | M |
| E15-S4 | As an **IT admin**, I want cost per completed run. | M |

**Acceptance criteria.**

- **E15-S1** Given no pending approvals, failures or reconciler findings, when the cockpit loads, then it shows the all-clear state and the brakes control only.
- **E15-S2** Given ≥1 completed run, when the metrics view is opened, then each metric in 03 §8 shows value, n, date range, and the SQL view version; sandbox data is excluded from real-run metrics.
- **E15-S3** Given a date range, when the pack is exported, then it contains the metrics, the chain verification result, and the list of runs with links to their reconstructions.
- **E15-S4** Given a window, then cost per completed run = (model + hosting prorated + messaging) / completed runs, components shown separately.

---

## 2. Build order (sprints, from PRD v0.9 §11 re-cut)

| Sprint | Dates | Goal |
|---|---|---|
| S0 | Fri 27 – Sun 29 Nov | Storyboard/epics/PRD (these docs); Totul spec read; least-privilege spike on Totul write identity; harness choice (Letta vs grok-build) spike; repo scaffold; simulated adapter skeleton; brain schema. |
| S1 | Mon 30 Nov – Sun 6 Dec | Safety core end to end on one action (`mail.send`) on the pilot tenant; Home/inbox; composer + scheduling; thread/tabs/Home; automation designer v0 + runtime with `person.joined` → invite. **First operation run by Sun 6 Dec.** |
| S2 | Mon 7 – Sun 13 Dec | Thin research/deck/design; build/preview/publish to VPS; completion events; reminder/report; policy refusals; injection suite; sandbox live **Fri 11 (freeze)**; runs 5 by Wed 9, 30 by Sun 13. |
| S3 | Mon 14 – Sun 20 Dec | Harden only; monitoring live; demo/pitch drafts recorded from real runs. |
| S4 | Mon 21 – Sun 27 Dec | Lock (22), QA (24). Submit **Mon 28 Dec**. |

Note the order: the automation runtime and the send path are built **before** the thin creative modes, because real runs (AC-1) come from operation runs and loop runs, both of which need the REAL epics first.

## 3. Stop rules (carried from seed §8, adapted)

- **Under 5 real runs by Thu 10 Dec:** cut E8 and E10 to their thinnest (fixed template, no regenerate), drop E7-S4, keep going.
- **Totul VPS deploy path not working by Fri 4 Dec:** publish to a Totul-hosted file location or a VPS reached by the team's own deploy agent under the same Actor contract; disclose. Do not publish to non-Totul hosting for the pilot without Dante's decision [OQ-D].
- **Totul join events unavailable:** poll the directory; disclose.
- **Any unapproved action in any log:** stop feature work until fixed.
