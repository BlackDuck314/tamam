# Tamam — PRD v1 (rebuilt from the ground up)

Status: DRAFT for Dante review. Supersedes the archived v0.9 (docs/archive/legacy-v0/).
Date: 2026-12-10. Author: Daedalus.

## 0. Read this first — what this PRD is, and is not

This is the specification for **Tamam**, rebuilt after the pivot from the "one M365 flow / judge
sandbox" direction. It is a **platform spec with a parameterized edge**, not "build this one app
for this one person."

Four things are explicitly **parameterized, not hardcoded** (Dante's standing correction):

| Concern | In the PRD | In THIS first implementation |
|---|---|---|
| User / persona | persona-agnostic; any knowledge worker who owns a loop | canary: an onboarding manager (see §6) |
| Models | model-agnostic; a routing layer picks the model per task | Kiruna + DeepSeek (see §8) |
| Hosting | structural fluidity; host/endpoint is config, not architecture | the estate (see §8) |
| Editors / tools | essential native editors + external-tool triggers | the essential set (§4) is native; everything else is delegated |

Nothing in the requirements below may silently assume the canary, the model, the host, or a persona.

---

## 1. What Tamam is

Tamam turns one person's chosen problems into **delivered, verified outcomes**, holding the whole
span of a job end to end, through a team of resident AI teammates (**Tams**) anchored in one
governed **brain**.

The core thesis (Dante, "The Doorman, the Chef, and the Job Description"): AI makes handoffs
cheap, so one person can own a loop that used to need a team. Tamam is the surface + the memory +
the teammates that make that loop possible, with security as a first-class pillar, not a bolted-on gate.

## 2. Objective function

**Maximize verified delivered value per unit of human attention**, within hard limits:

- security and compliance gates **never** trade against convenience;
- the human stays **in command** (accountability, consequential approvals) but **not in every loop**;
- **human attention is the scarce resource** — everything that can be done by a Tam within policy
  and auditably, is done by a Tam; nothing interrupts the human except a decision only the human
  can make.

## 3. The product surface (the spatial field)

One continuous **spatial field**, not a set of "modes" or windows (Scott Jenson's working-memory
model). Three elements are the *same thing* at different zoom:

1. **The notch** (top-center): an always-on attention anchor — the CoS Tam always present + the
   current team's specialist Tams, with a team switch. Center = working, edge = periphery.
2. **The object field** (the desktop): loose spatial memory of objects, grouped into **spaces**
   (bundles of object-references + a chat + context). Placement is memory.
3. **The sliding sheet** (bottom): the chat. Docked / peek / half / full, drag-adjustable,
   **auto-peek-then-settle**. Its scope is a **gradient**: it seeds from the focused object, shows
   the enclosing space, and can reach the whole brain — *through the cop* — never as a wall.

Key properties:

- **Legibility over cleverness**: the zoom keeps content readable at every size; no blur/scale effects.
- **Nothing is a silo**: the chat can reach anywhere in the brain, but every reach is scored by the cop and the scope is always visible.

## 4. Objects, spaces, teams, and Tams

- **Object** — the unit of work: file, note, link, chat, flow, deck, source-pointer. Atomic.
- **Space** — a bundle (a *contextual reference-group*, not an owning folder): a set of object-references + the chat + the context. An object may belong to many spaces (same pointer model as the brain).
- **Team** — a named set of Tams ("who is here"), **decoupled** from spaces ("what you are looking at"). Any team points at any space; switching one never rebuilds the other.
- **Tam** — an AI teammate: a role with a human boss, scope, permissions, autonomy level
  (watch → suggest → act-with-approval → act-alone), an objective + metrics, a notification policy, and a kill switch. No orphan Tams.
- **CoS Tam** — one per user, global, undeletable: oversees the specialist Tams, briefs at an
  agreed cadence, and is the **only** Tam that may interrupt the human.

### Editors (the essential native set, per Q1 middle-ground)

Native: **document, table, chart, flow.** (A "deck" is a **recipe** over document + graphics, not a
distinct editor.) Everything deeper (a complex spreadsheet, a vector editor, a video tool) is an
**external-tool trigger**: the Tam opens the right tool with your context, watches, and pulls the
result back into the brain.

### Recipes (the generative layer)

A **recipe** is "how to create something, consistently and correctly," parameterized and authored
by (a) the platform, and (b) users. Three flavors:

- **consistent** — a document / chart / dashboard in the same shape;
- **informationally-correct** — legal format, structured MoM, letter;
- **policy-aligned** — e.g. an HR policy, security training, or onboarding deck that must satisfy
  multiple policies at once. Recipes compose (a course = document recipe + deck recipe + policy constraints).

The PRD ships a **small recipe library** (role-onboarding, security-training, compliance-dashboard)
as current configuration — the mechanism is recipe-parameterized, not recipe-hardcoded.

## 5. The security pillar — the censor / auditor ("cop")

First-class, as important as the surface. "Abu Dhabi police" model: you never see it unless there's
a reason. Three layers (full spec: docs/architecture/censor-auditor-spec.md):

1. **Inline censor** — quiet-by-default: every intake (chat / email / WhatsApp / Telegram / file /
   tool result) is scored (Jev/decision model + local DLP **before** any external endpoint, so a
   secret is never sent out to be identified). Below threshold → log only; above → loud.
2. **Delayed random re-review** — weighted-random, variable-rate re-sampling of *past* intakes in
   *hindsight* context (what actually happened downstream, from the ledger). Never a fixed schedule.
3. **Escalation cop (auditor)** — triggered by threshold breach or a delayed-review hit: full
   assessment → resolution proposed to the **principal** (block / block+safe-alternative /
   quarantine / ask / allow), in a modal.

Hard rules:

- **No human override of a categorically-forbidden action** — not the CoS, not the Tams, not the
  principal. The only lever is changing *policy* (a separate, audited act).
- The auditor reports to the **principal**, independent of the CoS and operational Tams.
- Every decision is hash-chained and auditable.

## 6. The canary (test spine, NOT the product identity)

One real end-to-end story to exercise everything. It is a **canary use case**, not a hardcoded
persona or a restriction. Persona: an **onboarding manager** owning the new-employee loop.

1. **Inbound trigger** — simulated HRMS email: "Dana Silva (Cyber Analyst) hired, start in 7 days."
2. **Brain + context** — the CoS assembles the role, department, regulated/cyber classification,
   training inventory, and compliance tracker state.
3. **IT provisioning** — the Tam drafts a helpdesk ticket (account + permissions from the role
   template) and files it; human approves within policy.
4. **Gap discovery** — "no security training for this cyber role" surfaces as a *needs-you*.
5. **Research** — the Tam researches what the training must cover, grounded and cited.
6. **Author** — generate the course via a policy-aligned recipe (satisfies HR **and** Security).
7. **Approve** — HR + Security approval through the sheet; the cop gates silently.
8. **Publish** — to the training portal (external tool the brain points to); send the link to Dana.
9. **Capture** — attendance + evaluation recorded; compliance tracker updated.
10. **Move-the-needle** — "X of N new hires haven't completed training" → the Tam *suggests* a
    reminder flow.
11. **Build the flow** — chat-draw the reminder flow (remind → escalate after no response),
    simulate (nothing sends), publish; objective-nudge + always-on governance.
12. **Report to the boss** — the Tam recommends what to show, builds a dashboard, publishes, shares.

## 7. Functionality requirements (summary)

The full requirements are enumerated in the backlog (§9). Categories:

- **FR-SURFACE**: notch (CoS + roster + team switch), object field (spatial, bundles, zoom), sheet
  (drag, peek/settle, scope gradient), team shelf, space switch.
- **FR-ENGINE**: essential editors (document/table/chart/flow); recipes (platform + user); external-tool triggers.
- **FR-TEAM**: create/switch/modify teams and Tams; CoS briefings; autonomy + notification policy; coaching.
- **FR-BRAIN**: knowledge graph + provenance; typed pointers; role-derived policy; recall into any Tam.
- **FR-COP** (see §5): inline censor, delayed re-review, escalation auditor, no-override rule, hash-chained audit.
- **FR-RUNTIME**: Letta agents (CoS + specialists), TamRuntime adapter, model routing; model/host as config.
- **FR-FLOW**: chat-drawn flow editor (the Power-Automate killer), simulation, publish, objective-nudge.
- **FR-ADAPTERS**: HRMS / helpdesk / LMS / compliance / BI ports — **simulated** for the canary, real later.

## 8. Current configuration (NOT architecture)

For this first implementation only:

- **Host**: the estate (Kiruna as the primary compute target; social02 as the dev/orchestration host).
- **Model**: DeepSeek (via the routing layer; the routing layer is the architecture, DeepSeek is the config).
- **Adapters**: simulated (HRMS/helpdesk/LMS/compliance/BI are stubs behind the real interface contracts).
- **Recipe library**: role-onboarding, security-training, compliance-dashboard (seed recipes).
- **Canary**: the onboarding-manager story (§6).

## 9. Decisions (settled 2026-12-10)

1. **Editor scope line** (ADR) — **DECIDED**: document/table/chart/flow native; everything else external-trigger (deck = recipe-over-native).: where does "native essential" end and "delegate to external" begin?
   Proposed: document/table/chart/flow native; **everything else external-trigger** — including the
   full spreadsheet, the vector/design tool, the deck (recipe-over-native). Approve or draw a different line?
2. **Cop escalation surface** (requirement) — **DECIDED**: block/ask/quarantine/safe-alternative = blocking modal; benign-with-note = inline, dismissible.: when the cop escalates, is it always a blocking modal,
   or can a *low-but-nonzero* finding be a non-blocking inline notice the user can dismiss? Proposed:
   block/ask = modal; quarantine/safe-alternative = modal; benign-with-note = inline, dismissible.
3. **Delayed-re-review rate** (ADR) — **DECIDED**: conservative launch (credential, external-send, LLM-generated-action surfaces only), widen on evidence.: default the weighted-random re-sample budget — how aggressive to
   be at launch vs. how much compute to spend? Proposed: start conservative (only credential,
   external-send, and LLM-generated-action surfaces get re-sampled), widen on evidence.
4. **Briefing cadence default** (requirement) — **DECIDED**: morning + evening.: the CoS briefing rhythm (morning/evening/mid-day/morning-only).
5. **First demo target** (requirement) — **DECIDED**: 28-Dec Championship first; §6 canary is the demoable spine.: is the 28-Dec Championship the first milestone, and is the
   canary §6 the demoable spine — or do we ship a wider slice?

---

## 10. Success (for this first cut)

The canary §6 runs end to end, with the cop visibly auditing (not just present), the brain as the
memory across every step, the Tams doing the work with the human approving only the consequential
moments, and the model/host/persona/adapters demonstrably *swappable* (proving they are config, not
architecture).
