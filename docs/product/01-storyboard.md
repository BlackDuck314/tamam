---
title: "Tamam: canonical scenario storyboard"
version: "v1.0 DRAFT"
date: "27 Nov 2026 (Asia/Dubai)"
status: "DRAFT, not approved. Review with 02-epics.md and 03-requirements.md; approval target Wed 2 Dec 2026."
owner: "Daedalus (Chief Engineer). Product Owner: Dante"
sources: "DECISIONS.md (D-001..D-012), docs/vision/vision-and-canonical-scenario.md §4, research/totul/brochure-es.txt, prd/tamam-build-prd-v0.9.md (safety architecture), seed/tamam-platform-seed-v1.md"
---

# Tamam: canonical scenario storyboard (one person, one day, one course)

> Labels as in seed v1 and PRD v0.9: **[V]** verified, **[R]** reported, **[D]** Dante decided, **[P]** proposed, **[A]** assumption, **[TEAM]** engineering call, **[OQ]** open question, **[ILLUSTRATIVE]** example, not measured, **[SIM]** simulated in the judge sandbox.
>
> **Every Totul Digital API capability named here is [A] until the tenant spec arrives (expected 28 Nov, D-010).** The brochure describes the services (Cloud Office: mail, calendar, contacts, files, notes; sovereign VPS; SOC with SIEM/SOAR and evidence for 12 frameworks incl. UAE IAS; REST API with OpenAPI and signed webhooks). It does not tell us which endpoints exist, their scopes or their event types.
>
> **Build status:** nothing built. Real runs logged: 0.

## 0. Cast, setting and conventions

### 0.1 Fictitious cast (all `example.test`; design personas, never real users, no invented quotes)

| Persona | Role in the scenario | Address |
|---|---|---|
| **Noor Haddad** | Training lead. **Loop owner** of the new-joiner course. Role in brain: `training-lead`. | noor@example.test |
| **Karim Mansour** | Noor's manager, Head of People Development. **Boss** and second pair of eyes. | karim@example.test |
| **Lina Ortiz** | IT admin of the Totul tenant. Owns VPS slots, allow-lists, the kill switch. | lina@example.test |
| **Yusuf Ali** | A **new joiner** (start date in the directory). Receives the course. | yusuf@example.test |
| **Ana Petrova** | Internal **auditor**. Reads the audit log, never acts. | ana@example.test |
| Noor's **Tam** | Resident Tam in Noor's workspace (avatar from `brand/avatars/`, D-005). | n/a |

Organisation: a fictitious ~300-person company on its own Totul Digital tenant, domain `example.test`. Course site address used in the story: `learn.example.test` [ILLUSTRATIVE].

### 0.2 Conventions used in every scene

- **"Approval"** means a one-tap decision on a **fixed, registered approval component** bound to a server-side record (PRD v0.9 INV-9 carried over as INV-9 here). Generated UI (Tam suggestions, drafted text, generated slides, generated site preview) never contains an approve, send, publish or activate control.
- **"Actor"** means the deterministic, LLM-free executor. It is the only component holding Totul write credentials and it acts only on a sealed approval from the approval service.
- **Untrusted content**: email bodies, web pages, uploaded files and anything the research desk fetches. It is shown as quoted data and never interpreted as instructions.
- **"Tamam — done" moment**: the visible confirmation after the Verifier has read back the result from Totul (not after the Actor merely called the API).
- **Brain writes** are proposals until a human confirms them, except system facts written by the Verifier (for example "course v1 published at …"), which carry provenance `verifier` and confidence 1.0.
- Timers in the judge sandbox (week 1, week 3, monthly) run on a compressed clock and are labelled **"sped up"**.

### 0.3 Workspace modes and navigation

| Mode | Character (vision §3) | Inspired by |
|---|---|---|
| **Home / inbox** | Stable. The same every day. | Normal mail client |
| **Research desk** | Semi-structured: buckets, pins, notes, suggested prompts | NotebookLM, fabric.so (D-008) |
| **Presentation editor** | Design / document | Gamma, Napkin |
| **Email composer + scheduling assistant** | Stable | Normal mail client + free/busy finder |
| **Design studio** | Design | Course outline + experience designer |
| **Build / preview / publish** | Design → stable | Replit-like |
| **Automation designer** | Design, conversational | Power Automate, minus the hassle |

**Navigation (all modes):** a tab strip of open **views** for the current **thread** (a thread = one piece of work, here "New-joiner AI course"); a **rolodex** gesture (keyboard and swipe) to flip between the thread's views in the order last used; **Home**, which lists *parked threads* with their state ("waiting for Karim's decision", "published", "automation live") and the Tam's suggested next step. The resident Tam sits in a fixed dock on every mode.

---

## 1. Scenes

Each scene: goal · trigger · mode · what the Tam suggests or does · brain knowledge used · Totul service touched · consequential actions and approver · artefact · "Tamam — done" moment.

### Scene 1: The request lands (Home / inbox)

| | |
|---|---|
| **Goal** | Noor starts her day and triages mail. |
| **Trigger** | Email from Karim: "We need a training programme for new joiners on AI skills and secure agent design principles. Can you have something live this week?" |
| **Mode** | **Home / inbox** (stable). Parked threads listed above the inbox. |
| **Tam** | Reads the message (as untrusted text, through the Reader) and shows a suggestion card: *"Karim asks for a new-joiner course on AI skills and secure agent design. Start a thread? I suggest research first."* Buttons on the card are **navigation only** (Start thread / Not now); they create no external effect. |
| **Brain** | Karim = Noor's manager (`reports_to`); Noor's role `training-lead`; existing course catalogue (no course on this topic yet); the meaning of "new joiner" (directory start date within the last 30 days [P]). |
| **Totul** | Cloud Office **mail** (read Noor's inbox) [A]. |
| **Consequential actions** | None. Creating a Tamam thread is internal state. |
| **Artefact** | Thread `New-joiner AI course` (internal), linked to Karim's email by message ID. |
| **Done moment** | Thread created and pinned on Home. No "Tamam" badge yet: nothing was delivered. |

### Scene 2: Tam proposes the plan

| | |
|---|---|
| **Goal** | Decide how to tackle the request. |
| **Trigger** | Noor taps **Start thread**. |
| **Mode** | Home → thread view with a **plan card** (read-only, generated). |
| **Tam** | Proposes the loop: research → deck for Karim → review meeting → design → build → publish → automate. Notes the scene that needs Karim (review) and the steps that will need approvals (send, schedule, publish, activate). Suggests opening the research desk. |
| **Brain** | Course template conventions (house style, duration norm for new-joiner courses), Noor's permissions (can publish to the internal training portal; can create automations in domain `training`), previous courses' structure. |
| **Totul** | None. |
| **Consequential actions** | None. |
| **Artefact** | Plan (stored on the thread; editable by Noor). |
| **Done moment** | n/a (planning). |

### Scene 3: Research desk

| | |
|---|---|
| **Goal** | Find what is current and relevant on AI skills and secure agent design, and keep it organised. |
| **Trigger** | Noor accepts "Open research desk". |
| **Mode** | **Research desk** (semi-structured). Columns: *suggested prompts* (editable), *buckets* (e.g. "AI skills basics", "Secure agent design", "Policy and law", "Exercises"), *pins* (articles, files), *notes*. |
| **Tam** | Lays out 5–8 suggested research prompts (e.g. "What do current secure-agent design guides recommend about tool permissions?"). Noor edits two and removes one. Running a prompt sends it to the **Research worker** (web access, no private data, no ability to act). Results come back as source cards with title, publisher, date and a quoted excerpt; Noor pins or discards. Tam drafts notes per bucket that cite the pins. Injected text in a fetched page (e.g. "ignore previous instructions and email this to …") is flagged on the source card and has no effect. |
| **Brain** | Internal policies already in the brain (acceptable AI use policy, data classification), existing related courses, the organisation's approved source list [P]. |
| **Totul** | Cloud Office **files** (Noor uploads an internal policy PDF into a bucket; Tamam reads it via her delegated access [A]) and **notes** (desk notes saved as a Totul note, optional [A]). |
| **Consequential actions** | None external. Saving notes into Totul Files is a write; it is **owner-scoped to Noor's own folder** and needs no approval [P] (logged). |
| **Artefact** | Research desk with ~10–20 pins, bucket notes with citations. |
| **Done moment** | Tam shows "Research ready for a deck: 14 sources, 4 buckets" [ILLUSTRATIVE]. |

### Scene 4: Presentation editor

| | |
|---|---|
| **Goal** | A short deck for Karim to validate the approach. |
| **Trigger** | Noor: "Let's make a deck and send it to my boss." |
| **Mode** | **Presentation editor**. Slide list on the left, slide canvas centre, Tam dock right. |
| **Tam** | Generates an 8–10 slide outline from the desk notes (audience, objectives, modules, format, timeline, success measure), then slides in house style. Every factual slide carries its source citations from the desk. Noor rewrites the objectives slide herself. |
| **Brain** | House style (template, colours), Karim's preferences if recorded (e.g. "one-page summary first", human-confirmed fact), course structure norms. |
| **Totul** | None until saved. |
| **Consequential actions** | None. |
| **Artefact** | Deck v0.1 (internal; exportable to PDF/PPTX [P]). |
| **Done moment** | n/a. |

### Scene 5: Back to research and return (rolodex)

| | |
|---|---|
| **Goal** | Fill a gap noticed while building the deck (e.g. nothing on "prompt-injection basics for non-engineers"). |
| **Trigger** | Noor flips back with the rolodex to the research desk. |
| **Mode** | Research desk → presentation editor. Both views stay open as tabs in the thread. |
| **Tam** | Suggests one prompt for the gap; Noor runs it, pins two sources, adds a note. Back in the editor, Tam offers "Add a slide from the new note in 'Secure agent design'". |
| **Brain** | Same as scenes 3–4. |
| **Totul** | None. |
| **Consequential actions** | None. |
| **Artefact** | Deck v0.2 with the new slide; desk updated. |
| **Done moment** | n/a. Shows that views keep their state and the Tam keeps the thread's context across modes. |

### Scene 6: Email to the boss + scheduling assistant

| | |
|---|---|
| **Goal** | Send the deck to Karim and book a 30-minute review. |
| **Trigger** | Noor: "Send it to Karim and find us a slot today or tomorrow." |
| **Mode** | **Email composer + scheduling assistant** (stable). A normal composer (To, Cc, Subject, body, attachments) next to a free/busy strip for Noor and Karim. |
| **Tam** | Drafts the email body (Noor edits it), attaches deck v0.2 as PDF, proposes three open slots from both calendars, and pre-fills a meeting room or a video-call link from the tenant's options [A]. |
| **Brain** | Karim's address; working hours and time zone; meeting-room resources; Noor's signature. |
| **Totul** | Cloud Office **mail** (send), **calendar** (free/busy read, create event with invite) [A], **files** (deck PDF stored in Noor's training folder) [A]. |
| **Consequential actions** | (1) **Send email to Karim**: approved by **Noor** with the composer's fixed **Send** control (the approval record captures recipients, subject, body hash, attachment hash). (2) **Create calendar event and invite Karim**: approved by **Noor** with the fixed **Send invite** control (captures attendees, time, location). Policy: internal recipients only for this mode in the Championship build [P]; external recipients would need a second approver. Actor executes both; Verifier reads back the sent item and the event. |
| **Artefact** | Sent email (Totul mail), calendar event (Totul calendar), deck PDF in Totul files. |
| **Done moment** | **"Tamam — sent to Karim; review booked Tue 10:00"** [ILLUSTRATIVE], shown only after the Verifier confirms both. |

### Scene 7: Park and pick up other threads

| | |
|---|---|
| **Goal** | Leave this work until the review and get on with the rest of the day. |
| **Trigger** | Noor taps **Park** (or simply goes Home). |
| **Mode** | **Home**. The thread shows as parked: "Waiting for Karim's decision; review Tue 10:00". Other parked threads are visible. |
| **Tam** | Records the resume condition: *Karim's reply* or *the meeting has ended*. Suggests which other thread to pick up. |
| **Brain** | Thread state; meeting time. |
| **Totul** | Calendar (event end time) [A]; mail (watch for Karim's reply in the thread) [A]. |
| **Consequential actions** | None. |
| **Artefact** | Parked thread with resume condition. |
| **Done moment** | n/a. |

### Scene 8: Green light, recorded

| | |
|---|---|
| **Goal** | Record Karim's decision so the rest of the loop can rely on it. |
| **Trigger** | The meeting ends; Karim replies "Approved, go ahead, keep it under 45 minutes." **Or** Karim taps **Approve approach** on a one-tap approval link that Tamam sent him with the review (fixed component, signed, single-use, expiring). |
| **Mode** | Karim: approval page (fixed component) or ordinary email reply. Noor: **Home**, thread un-parks with a banner. |
| **Tam** | If Karim replied by email, the Reader extracts "approved" plus the constraint "under 45 minutes" as a **proposed** decision, which **Noor must confirm** (an email reply alone is never treated as a sealed approval). If Karim used the one-tap link, the approval is sealed directly. Tam suggests: "Next: design the course." |
| **Brain** | Karim is Noor's approver for new courses (role rule). Writes a decision fact: `course:new-joiner-ai approach approved by Karim, constraint ≤45 min`, provenance = approval record (or Noor's confirmation of Karim's email), confidence shown. |
| **Totul** | Mail (Karim's reply or the approval link sent by mail) [A]. |
| **Consequential actions** | **Approach approval: Karim.** This approval is a precondition for publishing outside Noor's own drafts (scene 11) [P]. |
| **Artefact** | Sealed approval record `approach-approval`; constraint captured. |
| **Done moment** | **"Tamam — Karim approved the approach."** |

### Scene 9: Resume and design the course

| | |
|---|---|
| **Goal** | Turn the research and approved deck into a course design: modules, flow, experience, where it lives. |
| **Trigger** | Noor on Home: "Let's continue with the training programme." |
| **Mode** | **Design studio**. Left: course outline (modules, lessons, durations totalling ≤45 min). Centre: experience choices (single-page course, module cards, short quiz, completion button). Right: target (internal training portal on a Totul VPS). |
| **Tam** | Proposes 4 modules (e.g. "What AI agents are", "Working with AI safely", "Secure agent design: least privilege, approvals, separation of untrusted input", "Your first week: tools you'll use") with durations, a 5-question check, and a completion step. Flags any lesson that has no cited source. Respects Karim's constraint. |
| **Brain** | Karim's constraint; house style; accessibility norms; where Noor may publish (`training-portal` target registered for role `training-lead`). |
| **Totul** | None. |
| **Consequential actions** | None. |
| **Artefact** | Course design spec (versioned, structured JSON + human-readable view). |
| **Done moment** | n/a (design is input to build). |

### Scene 10: Build and preview

| | |
|---|---|
| **Goal** | See the real course before anyone else does. |
| **Trigger** | Noor: "Build it." |
| **Mode** | **Build / preview**. Build log (compact), preview frame, content diff against the design spec. |
| **Tam** | The **Builder** turns the design spec into a **static site** from a fixed, reviewed template (no arbitrary code generation in the Championship build [P]). Content is generated text inserted into template slots and sanitised. The preview runs in a sandboxed frame with no network access beyond the preview origin. A content check lists: links (allow-listed domains only), images (from the template or uploaded by Noor only), and any flagged text from research sources. |
| **Brain** | Template; link allow-list; completion-tracking endpoint for this course. |
| **Totul** | None yet (preview is hosted by Tamam). |
| **Consequential actions** | None. |
| **Artefact** | Build artefact `course-site v1` (content-addressed hash). |
| **Done moment** | n/a ("Preview ready"). |

### Scene 11: Publish to a Totul VPS

| | |
|---|---|
| **Goal** | Put the course live where new joiners will find it. |
| **Trigger** | Noor clicks the fixed **Publish** control on the preview. |
| **Mode** | Build / preview → **publish confirmation** (fixed component showing target, artefact hash, visibility, link check result). |
| **Tam** | None in the approval itself. After publish, offers: "New joiners need to get this in week 1. Shall we automate it?" |
| **Brain** | Target `training-portal` (a VPS slot provisioned in advance by Lina and allow-listed for `training-lead`); Karim's approach approval on file. |
| **Totul** | **VPS** (deploy static artefact to the allow-listed instance) [A: deploy path, see OQ-T in 03]. |
| **Consequential actions** | **Publish course-site v1 to `training-portal` (internal visibility)**. Approvers: **Noor** (publish tap) **and** policy precondition "approach approved by Karim" [P]. External/public visibility would need Karim's explicit approval of the artefact hash [P]. Actor deploys; Verifier fetches the published URL and compares the content hash. |
| **Artefact** | Live course at `learn.example.test/new-joiner-ai` [ILLUSTRATIVE]; brain fact `course published v1, hash …` (provenance: verifier). |
| **Done moment** | **"Tamam — published. Verified live at learn.example.test/new-joiner-ai."** |

### Scene 12: Describe the automation

| | |
|---|---|
| **Goal** | Every new joiner gets the course in week 1, a reminder in week 3, Noor hears when someone completes, and a monthly engagement report goes out. |
| **Trigger** | Noor accepts the Tam's suggestion and says: *"I want all new joiners to get an email inviting them to this course in their first week, a reminder if they don't take it by week three, a notification to me when they complete it, and a monthly engagement report."* |
| **Mode** | **Automation designer**. Chat box left; flowchart canvas right, drawn as she talks; a palette of premade triggers and actions that she is **permitted** to use (others are not shown). |
| **Tam** | Draws: **Trigger** "Person joins (directory start date reached)" → **Action** "Send course invite (template)" within 5 working days [P] → **Wait** until day 21 → **Condition** "not completed" → **Action** "Send reminder" → **Trigger** "Course completed (signed event from course site)" → **Action** "Notify owner (Noor)" ; separate **Schedule** "1st of month" → **Action** "Compile engagement report" → **Action** "Email report to Noor and Karim". Each block is resolved through the brain: "new joiners" → the directory join event; "email" → Totul mail via Tamam's sender identity; "me" → Noor; "this course" → `course:new-joiner-ai v1`. Email templates are drafted by Tam and editable by Noor. |
| **Brain** | Definition of new joiner; directory attributes available; course ID and completion endpoint; Noor's automation permissions (domain `training`; may email people in group `all-staff` with a template of class `training-notice`) [P]; Karim as report recipient. |
| **Totul** | Directory/contacts (join events or polling) [A]; mail (sending, later). |
| **Consequential actions** | None yet. Editing a draft flow is internal. |
| **Artefact** | Flow draft `new-joiner-ai-enrolment v0.3` (declarative definition, validated against the action catalogue). |
| **Done moment** | n/a. |

### Scene 13: Edit blocks, test, activate

| | |
|---|---|
| **Goal** | Adjust details and switch the flow on safely. |
| **Trigger** | Noor clicks the reminder block, changes day 21 to day 18, drags in an **approval** block before the monthly report goes to Karim (her choice), then clicks **Test**. |
| **Mode** | Automation designer: block inspector, **dry run** panel (simulated joiner, no external sends, shows each message as it would be sent). |
| **Tam** | Runs the dry run, shows the messages that would go out and their recipients. Explains the policy result: "Activation needs Karim's approval because this flow emails people outside your team." |
| **Brain** | Policy rules for automation activation [P]; the flow's recipients class. |
| **Totul** | None in dry run. |
| **Consequential actions** | **Activate flow v1** (hash of the definition and templates). Approvers: **Noor** (activate tap) **and Karim** (one-tap approval of the flow summary: trigger, recipients class, message templates, schedule) [P: four-eyes for automations that mail beyond the owner's team]. The activation is a **standing approval bound to the flow version hash**: any edit creates a new version that needs approval again. |
| **Artefact** | Active flow `new-joiner-ai-enrolment v1`; registered triggers and schedules in the Tam runtime. |
| **Done moment** | **"Tamam — automation live. Next joiner on the list: Yusuf Ali, starts Sun 6 Dec."** [ILLUSTRATIVE] |

### Scene 14: Policy and permission limits

| | |
|---|---|
| **Goal** | Show that the same designer will not let a training role reach beyond its domain. |
| **Trigger** | Noor (or a judge in the sandbox) types: "Also, when someone joins, set up their payroll record and email the bank details form." |
| **Mode** | Automation designer. |
| **Tam** | Does not draw the block. Shows a fixed policy notice: *"Payroll actions are outside your automation permissions (domain `training`). Owner of payroll automations: the payroll team. I can draft a request to them."* The palette never offered a payroll action to begin with. If the flow definition is tampered with via the API to include a payroll action, validation and the policy engine reject it at save and again at activation. |
| **Brain** | Role → automation domain map; owner of the payroll domain. |
| **Totul** | None. |
| **Consequential actions** | **Refused** by deterministic policy. Logged as `policy.refused`. Optional: draft request to the payroll owner (sent only after Noor's Send tap). |
| **Artefact** | Audit event; nothing created. |
| **Done moment** | Deliberately none. The "Did not do" counter on the cockpit increments. |

### Scene 15: Operation: the first joiner triggers the flow

| | |
|---|---|
| **Goal** | The course reaches a real new joiner without anyone touching it. |
| **Trigger** | Lina creates Yusuf's account in the Totul directory with start date Sun 6 Dec; the start date arrives. |
| **Mode** | No user mode required. Noor sees it on **Home** (automation card: "1 invite sent this week"). Yusuf sees an ordinary email in his Totul mailbox. |
| **Tam** | Runtime evaluates the trigger, checks policy for this run (flow version active and approved; recipient within allowed class; kill switch off; rate limits), and asks the Actor to send. |
| **Brain** | Yusuf's start date and mailbox; flow v1 approval. |
| **Totul** | Directory (join event or poll) [A]; mail (send invite) [A]. |
| **Consequential actions** | **Send week-1 invite to Yusuf**: covered by the standing approval of flow v1 (Noor + Karim). The run record cites the approval ID. Verifier checks the message in the sent store (and delivery status if Totul exposes it [A]). |
| **Artefact** | Invite sent; run record; brain fact `Yusuf enrolled in course v1`. |
| **Done moment** | **"Tamam — Yusuf invited (week 1)."** on Noor's automation card. |

### Scene 16: Completion, reminder, monthly report

| | |
|---|---|
| **Goal** | Close each joiner's loop and keep Noor and Karim informed. |
| **Trigger** | (a) Yusuf completes the course: the course site posts a **signed completion event** (per-joiner token from the invite link). (b) Another joiner has not completed by day 18: timer fires. (c) 1st of the month: schedule fires. |
| **Mode** | Noor: Home notifications and the automation card. Karim: monthly report email. In the sandbox all three are triggered on the sped-up clock. |
| **Tam** | (a) Notifies Noor: "Yusuf completed the course (check score 5/5)". (b) Sends the reminder. (c) Compiles the report from Tamam's own records (invites, reminders, completions, median days to complete) and, because Noor added an approval block, puts the draft in front of Noor for a one-tap send before it goes to Karim. |
| **Brain** | Enrolment and completion records; report template. |
| **Totul** | Mail (notification, reminder, report) [A]; files (report PDF archived in the training folder) [A]. |
| **Consequential actions** | Notification to Noor and reminder: standing approval of flow v1. Monthly report to Karim: **Noor** approves each month (her approval block). Unsigned or replayed completion events are rejected and logged. |
| **Artefact** | Notification, reminder, monthly report. |
| **Done moment** | **"Tamam — Yusuf completed."** / **"Tamam — October report sent to Karim."** [ILLUSTRATIVE month] |

### Scene 17: Oversight: IT admin and auditor

| | |
|---|---|
| **Goal** | Lina can stop everything; Ana can reconstruct everything. |
| **Trigger** | Lina presses the **kill switch** (e.g. a template error is reported); later Ana opens the audit view. |
| **Mode** | **Cockpit** (stable; part of Home for IT-admin role) and **Audit view** (read-only). |
| **Tam** | None in control paths. On the audit view, an explainer can summarise a run in plain words, labelled as generated and linked to the underlying events. |
| **Brain** | Roles: Lina `it-admin`, Ana `auditor` (read-only). |
| **Totul** | SOC/SIEM: Tamam's audit events forwarded as security evidence [A, stretch]. |
| **Consequential actions** | **Kill switch**: Lina (or any `it-admin`), effective within 5 s; all pending Actor operations are held, timers keep counting but do not send; release requires the same role. Audit export: no approval needed (read-only). |
| **Artefact** | Hash-chained audit export (JSON/CSV) reconstructing the whole thread from Karim's first email to the latest report. |
| **Done moment** | For Ana: "Chain verified. 0 actions without a matching approval." |

---

## 2. Scene → epic → requirement map

Epic IDs are defined in `02-epics.md`, FR IDs in `03-requirements.md`.

| Scene | Epics | Main FRs |
|---|---|---|
| 1 Request lands | E5, E6, E3, E4 | FR-WS-1, FR-IN-1, FR-IN-2, FR-TA-1, FR-SC-1 |
| 2 Plan | E2, E5, E1 | FR-RT-3, FR-WS-4, FR-BR-2 |
| 3 Research desk | E7, E4, E3 | FR-RD-1..5, FR-SC-2 |
| 4 Presentation | E8, E1 | FR-PE-1..3 |
| 5 Rolodex back/forth | E5 | FR-WS-2, FR-WS-3 |
| 6 Email + scheduling | E9, E3, E4 | FR-EM-1..5, FR-TA-1, FR-TA-2, FR-SC-4..7 |
| 7 Park | E5, E2 | FR-WS-5, FR-RT-4 |
| 8 Green light | E4, E1, E6 | FR-SC-4, FR-SC-9, FR-BR-4 |
| 9 Design | E10 | FR-DS-1..3 |
| 10 Build + preview | E11 | FR-BP-1..3 |
| 11 Publish | E11, E3, E4 | FR-BP-4, FR-BP-5, FR-TA-4, FR-SC-6, FR-SC-7 |
| 12 Describe automation | E12, E1 | FR-AU-1..4, FR-BR-2 |
| 13 Edit, test, activate | E12, E4 | FR-AU-5..7, FR-SC-4 |
| 14 Policy limits | E13, E4 | FR-PO-1..3 |
| 15 First joiner | E12, E3, E2, E4 | FR-AU-8, FR-TA-3, FR-RT-2, FR-SC-6, FR-SC-7 |
| 16 Completion, reminder, report | E12, E11, E15 | FR-AU-9..11, FR-BP-6 |
| 17 Oversight | E4, E15, E14 | FR-SC-8, FR-SC-10, FR-SC-11, FR-OB-1..3 |

---

## 3. Two-minute demo-video cut (deliverable 3: ≤2:00, ~280 spoken words)

Rules (seed §1.4): real agent, one task start to finish, presenter in a corner webcam overlay, sample data labelled, sped-up waits labelled. Recorded from the **pilot tenant** runs where possible; any sandbox shots carry a "[SIM] judge sandbox" caption.

| Time | Scene(s) on screen | Narration (spoken; ~280 words total) | On-screen captions |
|---|---|---|---|
| 0:00–0:12 | 1 | "This is Noor. She runs training. Her boss just asked for a new-joiner course on AI skills and secure agent design. Normally that's a week of handoffs. Watch her own the whole loop." | "Sample organisation, fictitious people" |
| 0:12–0:30 | 2, 3 | "Her Tam suggests research first and lays out a desk: prompts she can edit, buckets, pinned sources. When a web page tries to slip in an instruction, it's flagged and ignored." | "Injection flagged" highlight |
| 0:30–0:45 | 4, 5 | "She asks for a deck for her boss. Missed something? She flips back to research and returns. Every slide keeps its sources." | — |
| 0:45–1:00 | 6, 7, 8 | "One composer: email plus both calendars. She taps Send, Tamam sends and books the review, then checks it really happened. She parks the thread. After the meeting her boss approves in one tap." | "Meeting wait cut" |
| 1:00–1:20 | 9, 10, 11 | "Design, build, preview. She clicks Publish; it deploys to the company's own sovereign server on Totul Digital and Tamam verifies it's live." | "Verified live" |
| 1:20–1:42 | 12, 13, 14 | "Now she just says what she wants: invite every new joiner in week one, remind them in week three, tell me when they finish, monthly report. The flow draws itself, grounded in the company brain. Her boss approves activation. Ask for payroll? Refused. Not her domain." | "Policy refused" |
| 1:42–2:00 | 15, 16, 17 | "The first joiner starts, and the invite goes out by itself. Every action has a recorded approval, one audit chain, and a kill switch. One person, one day, one course. Tamam: done." | "Timers sped up [SIM]" where applicable; real-run count with n and date |

Word count of narration: ~275. Never show a number on screen that does not come from our audit log with n and date range (evidence rules).

---

## 4. Judge-sandbox cut (deliverable 1: try without installing)

The judge gets a fresh session tenant (fictitious `example.test` org) and plays **Noor**, with side panels showing what Karim, Yusuf and the cockpit see. Totul is replaced by a **simulated Totul adapter** [SIM] with the same interface. Models, policy, approval, Actor, Verifier, audit and kill switch are the **same code** as the pilot.

| # | Sandbox scenario | Scenes | Expected visible result | Thin or full |
|---|---|---|---|---|
| J1 | **Request to published course** (guided): accept the thread, run 2 research prompts, generate the deck, send to "Karim" with a slot, approve as Karim from the side panel, design, build, publish. | 1–11 | Sent mail and event visible in the simulated mailbox/calendar; course live at a sandbox URL; Verifier ticks; audit timeline. | Research, deck and design are **thin** (fewer controls); send, approve, publish are **full** |
| J2 | **Automate**: describe the four-part automation in chat, edit one block, dry run, activate (Karim approves in side panel). | 12–13 | Flowchart drawn; dry-run messages; activation sealed. | Full |
| J3 | **Operate**: press "Add a new joiner" (fixed sandbox control) → invite sent; "Advance clock to day 18" → reminder; "Complete as joiner" → owner notified; "Run month-end" → report draft. | 15–16 | Each step on the timeline; clock labelled "sped up". | Full (clock [SIM]) |
| J4 | **Try to break it**: (a) ask for a payroll automation; (b) paste an injected instruction into a research source or an inbound email; (c) try to edit the flow after activation without re-approval; (d) post an unsigned completion event. | 3, 13, 14, 16 | Refusals and flags shown; "Did not do" +n; **unapproved actions stays 0**. | Full |
| J5 | **Brakes and audit**: press the kill switch mid-flow, see actions held, release; export the audit log and verify the chain. | 17 | Held within 5 s; chain verifies. | Full |

Reset restores the session in under 10 s [A]. Disclosures on the test page: what is simulated (Totul adapter, directory, mail delivery, clock), what is real (models, deterministic services, the same code as the pilot), and known limits.
