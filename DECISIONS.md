# Tamam — decision log

Newest first. **[D]** = Dante decided. **[P]** = proposed, waiting for Dante. **[TEAM]** = engineering call.

## 2026-11-27 (Dubai): presentation editor (E8 thin), engineering calls

Made while building branch `s2-deck`. Details and proof: `docs/architecture/s2-deck-report.md`.

| # | Decision | Status |
|---|---|---|
| T-E8-1 | **The deck is a separate service with no actions.** `services/deck` owns the `deck` schema. It reads the research desk's tables (latest notes, citations, findings, pinned in-scope sources) and has no Actor, composer or Totul import. The dependency-cruiser rule `deck-no-actions` enforces this, with a seeded violation. The desk learns "N slides affected" through a read-only `DeskArtefacts` port, so the desk does not import the deck. | [TEAM] |
| T-E8-2 | **Stale = provenance no longer holds, computed exactly.** Each slide records the passages it cites (source id, verbatim quote, offsets, source content hash) and the findings it drew on. A slide becomes stale only when one of *its* sources is unpinned, discarded or out of scope, or its hash changed, or one of *its* findings is no longer in its bucket's latest note. The flag is persisted and audited (`deck.slide.stale`) the first time it is seen. Regenerate re-reads the desk and clears it. New pins elsewhere do not mark slides stale. | [TEAM] |
| T-E8-3 | **PDF = our own deterministic writer, not Chromium.** Chromium's `page.pdf()` stamps creation dates and IDs, so the same deck would not hash the same twice. `services/deck/src/pdf.ts` is a small, dependency-free PDF 1.4 writer: the house template, standard Helvetica with WinAnsi, no /Info, no timestamp, no /ID. Its output is byte-identical for the same content, so the sha256 is reproducible. The cost is a plain look and Latin-1 text only (other scripts print as "?"). A richer renderer is a later lap. | [TEAM] |
| T-E8-4 | **The attachment hash is inside the mail seal, and attachment-free mail hashes are unchanged.** `mailContentHash` adds `attachments: [{name, mime, sha256}]` to the hashed object only when there is at least one attachment, and a test pins the pre-E8 value. Bytes are bound through their sha256. The Actor reads the bytes back from the deck exports by that hash and re-hashes them before accepting the op and again at execution (`attachment_mismatch`). TotulSim refuses bytes that do not match, and the Verifier compares the attachments it reads back. The real Totul adapter still needs attachment support (PENDING-REAL, waiting on the Totul spec). | [TEAM] |
| T-E8-5 | **An attachment is a deck export by id, and it must be current.** The composer accepts `attachment: {exportId}` only. It refuses a name or a bare hash, and it refuses an export whose deck version has moved on (any edit bumps the version). It checks this when building the approval and again when Noor presses Send. A stale export needs a new export and a new review. | [TEAM] |
| T-E8-6 | **Export is refused while any slide is stale.** This forces the plan-then-act loop: regenerate or review, then export. Model-written deck, outline and slide titles that trip the injection heuristics are withheld (replaced by a neutral fallback), because titles print unquoted. Bullets with instruction-like text are kept, but only as flagged quotations, in the editor and in the PDF. | [TEAM] |
| T-E8-7 | **The deck drafter reuses the gateway `research` role** (worker role, tools stripped, strict schemas, nonce-tagged untrusted JSON). It does not get a new routing role, so no routing-config change was needed. | [TEAM] |
| T-E8-8 | **PPTX (E8-S3, a Should) is not built in this lap.** | [TEAM] |

## 2026-11-27 (Dubai): research desk (E7 thin), engineering calls

Made while building branch `s2-research-desk`. Details and proof: `docs/architecture/s2-research-desk-report.md`.

| # | Decision | Status |
|---|---|---|
| T-E7-1 | **Two services, so the trifecta holds.** The Research worker (`services/research-worker`) has web access only: it gets prompt text (with addresses removed) and returns source cards. It has no private data and no actions, and dependency-cruiser rule `research-worker-no-private-data-or-actions` enforces this. The research desk (`services/research-desk`) holds the desk state and the internal files, and has no web access. | [TEAM] |
| T-E7-2 | Prompt suggestions and bucket notes use the gateway's existing **`research`** role. It is a worker role, so the gateway strips tools. No new `drafter` role was added. | [TEAM] |
| T-E7-3 | **The citation check is deterministic.** A sentence counts as cited only when its quote meets three tests: it is from a pinned, in-scope source; it appears verbatim in the stored source text, with offsets kept; and it shares at least 2 content words with the sentence. Every other factual sentence is marked "uncited". Questions and headings are not checked. This is a lexical proxy, not entailment. Measuring model quality against it is PENDING-REAL. | [TEAM] |
| T-E7-4 | Flagged sources stay visible and can still be pinned. A citation to a flagged source keeps its flags and is shown only as a quote. Nothing in a source can trigger anything. | [TEAM] |
| T-E7-5 | "Add file" (E7-S4) reads only text files (`.md`, `.txt`, at most 256 KB), only through the Totul READ port, from a picker of configured Totul Files shortcuts. PDF and Office files are out of scope for the thin desk. | [TEAM] |
| T-E7-6 | Live search and fetch adapters exist for Firecrawl, Perplexity (search results only) and plain HTTP (query string stripped). They have been tested only against local fake servers. Turning them on needs Dante's spend OK plus vault references. Until then, a deployment without web ports returns an explicit "no results". | [P] Dante: spend OK |

## 2026-11-27 ~00:45 (Dubai): first flow chosen

| # | Decision | Status |
|---|---|---|
| D-009 | **First flow = the new-joiner training course, end to end.** One loop owner (the training expert) gets a request and delivers a course on a new topic that needs research. The flow covers research, collaboration (review with the boss: deck, email, meeting), design, build, deploy (publish), and automation (every new joiner is enrolled in week 1, reminded in week 3, the owner is notified when someone completes, and a monthly engagement report goes out). This is Dante's canonical scenario from the vision. It replaces Daedalus's proposed "found → fixed → proven" flow, which becomes a candidate later lap. | [D] |
| D-010 | Totul Digital tenant access (tenant, API, spec) is being prepared by Valentin; expected ready 28 Nov. | [D] in progress |
| D-011 | Daedalus may SSH into Dante's laptop and work overnight. That includes the browser sessions for reverse-engineering NotebookLM and Fabric. Overnight work: storyboard → epics and requirements → UI/UX → wireframes → solution architecture. | [D] |
| D-013 | Runtime recommendation: **Letta for the resident Tams, grok-build as a sandboxed build-step worker**, behind a thin `TamRuntime` adapter (keeps Tams harness-agnostic). Neither runtime holds credentials; consequential tools are only `propose_action` into the approval/actor service. Evidence and scores: `docs/architecture/adr-runtime.md` (Letta 36/45, grok-build 32/45). Watch-out: Letta's Python/Postgres server is archived and the live line is letta-code (TS); its self-host server mode is experimental. | [P] Dante decides |
| D-012 | Course topic: default is Dante's example, "AI skills and secure agent design principles for new joiners". [P] Dante may swap in another topic that needs fresh research. | [P] |

## 2026-11-27 (Dubai): pivot away from the M365 shared-folder flow

Decided by Dante in the Daedalus CLI, conversation `tamam_build`.

| # | Decision | Status |
|---|---|---|
| D-001 | Seed v1's first flow (M365 shared-folder access request) is too narrow. Rethink the first flow so it is useful end to end. | [D] |
| D-002 | **No Microsoft Teams and no Microsoft 365.** The managed surface is a **Totul Digital** tenant (totuldigital.com: the team's own integrated platform covering cloud office, cloud/VPS, SOC/security and compliance, and network). Tamam takes over one tenant as an organisation and runs it: users, VMs, security monitoring, etc. | [D] |
| D-003 | Agent runtime: **grok-build** (xai-org, Apache-2.0) or **Letta**. Not decided yet. | [D] open |
| D-004 | Models: the usual open-weight families (DeepSeek, Kimi and similar). | [D] |
| D-005 | Tam avatars: the five mascots Dante sent on Telegram (Khatam, Thinker, Girih, Tamam!, Rosette) are the base. Optimise them as Rive animations. Source: `brand/avatars/`. | [D] |
| D-006 | Code lives at `gitlab.nmais1.pt/GreyDuck314/tamam` (private). | [D] |
| D-007 | Deploy on an estate server and publish through Cloudflare Tunnel. Prefer all-Cloudflare serverless if it fits the free tier. | [D] |
| D-008 | Reverse-engineer NotebookLM and Fabric (fabric.so), using Dante's accounts, Playwright and the REA skill, and reuse what we learn for the workspace modes. Grok Bot may be reverse-engineered too if useful. | [D] |

### Consequences for seed v1 and PRD v0.9
- PRD v0.9 (`prd/tamam-build-prd-v0.9.md`) is **superseded in part**. What carries over unchanged is the safety architecture: Reader without tools, deterministic policy, one-tap approval, least-privilege Actor without an LLM, Verifier, hash-chained audit, reconciler, kill switch, the generative-UI invariant, the originality rule, and the evidence rules. What changes is the flow, the channels (no Teams), the target platform (Totul Digital instead of M365/Graph), hosting (estate plus Cloudflare instead of Azure) and the runtime ADR.
- With Teams gone, the **Tamam workspace becomes the primary surface** for requesters and approvers, with email kept for notifications and approvals. This removes the conflict between seed v1 ("nobody learns a new portal") and the morphing-workspace vision.

## 2026-11-27 (Dubai, ~10:30): UI/UX foundation — three load-bearing walls + the nudge principle

Decided with Dante (CLI) after he rejected the v0 cockpit ("any other dashboard, and a bad one") and
flagged "wrong mental model". These replace the dashboard/judge-console/channel-native frame.

1. **Brain = source of truth, but it is a KNOWLEDGE STORE + INDEX, not a data store.** Facts, decisions and
   procedures live in the brain as nodes carrying TYPED POINTERS to data owned elsewhere (files, Drive, Git,
   DB, LMS, IdP, policy systems…). Rule for what goes in the brain: "stable and reusable → brain fact;
   changes often → pointer to be re-read." (Matches the estate brain's probeable_state vs historical/
   procedural/normative split.) Data-heavy artifacts stay in their systems; the brain points and re-observes.

2. **The surface = one desktop of objects, not "modes".** Chat, workspace, automation are not separate rooms;
   they are the same desktop where the only thing that changes is which object has focus and which renderer.
   One set of verbs (open/edit/send/automate/share). "Morphing" = changing focus, not switching apps.
   The Tam is a first-class object that acts on the rest. The conversation is the EDIT LOG of an object, not
   a separate artifact. (This is NotebookLM's source-grounded chat generalized.)

3. **Notch lives in the browser TAB (v1).** Tamam is a page; the notch is inside Tamam's own page (Rodolfo's
   "Kaduan · the notch" demo is this shape). The Tam sees only what is in the Tamam tab or brought to it —
   no ambient cross-site reading. An extension that floats over other content is a deliberate, separate,
   later decision (a security boundary, not a UI detail).

4. **The "move the needle" nudge (objective/metric): NOT required to publish.** The Tam should, on every flow,
   suggest the smallest action that converts observation into outcome: "this flow lists stuck tickets — want me
   to also nudge their owners to unstick them?" The nudge ladder is observe → inform → nudge someone → act →
   verify; the Tam pushes one rung toward action. Governance is separate and is NOT optional: every autonomous
   flow always has an owner, a kill switch, an audit trail, and reversibility. Objective/metric is the VALUE
   nudge; owner/kill-switch/trace is the SAFETY requirement. Do not conflate them.

Pending before wireframes: reverse-engineer NotebookLM and fabric.so (Dante's accounts, Playwright + REA skill)
and mine their source-pinning / citation / pattern UX; then draw the GRAYSCALE navigation+interaction pass
(flow first, no visual polish — Dante's standing instruction).

## 2026-11-27 (Dubai): spaces + two NotebookLM details (after live reverse-engineering)

- **Spaces per project.** Each project is a space with its own objects, sources, conversation and
  standing instructions (like a NotebookLM notebook / fabric space). The notch is global and follows
  you across spaces; the brain explorer spans all spaces. A flat global desktop would become a pile.
- **Grounding scope is visible in the input.** Like NotebookLM's "(5)" sources badge: the input always
  shows what the Tam can see for this question, and lets you tighten or widen it.
- **Opening a space/object starts with the Tam's briefing + 2-3 next steps**, never an empty prompt.
  The "move the needle" nudge lives there.
- fabric details adopted: the brain explorer is an openable object; generated outputs are objects
  that land on the desktop; notes can be pinned to a moment/spot/section of media; ambient ingestion
  (forwarded email etc.) lands as pointers in a space.

## 2026-11-27 (Dubai): Tams as a team + the notch as attention director

Dante approved wireframe v2's model ("we are on to something") and added the team layer.
- **Workspace = where work happens; Tams = teammates.** One **chief-of-staff Tam (CoS)** is always
  present, cannot be deleted, and oversees the rest. Specialist Tams are optional (zero is valid):
  each is in charge of a space, process, topic or watch, and is clickable from the notch for a chat.
- **Notch states:** ambient (Tam faces + status, never moves) → notify (badge/pulse, no interruption)
  → interrupt (notch expands with the item + decision; urgent only) ; plus minimized (dock-style line).
- **Only the CoS may interrupt.** Specialist Tams escalate to the CoS, which decides whether to break
  focus. Every interruption explains itself (rule, sender, deadline) and can be tuned into a policy.
- **A Tam is a role, not a persona:** owner, scope, policy-derived permissions, autonomy level
  (watch → suggest → act with approval → act alone), kill switch. Same governance as flows.
- **Tams vs flows:** flows are deterministic; Tams have judgment and conversation. Tams own flows.
- **The CoS manages the roster:** proposes creating, merging or retiring Tams based on use.
Next: study Grok's multi-bot/tasks model in Dante's Brave; wireframe v3 (notch states incl. a real
interrupt, Tam roster, talk to a Tam, create a Tam by description, CoS team view).

## 2026-11-27 (Dubai): CORE PRINCIPLE — human attention is the scarce resource

Stated by Dante; sits above every other UI/UX decision. Tamam's objective: verified value per unit of
human attention. Shift the burden of the task from the human to the AI; keep the human in command,
not in every loop.

- **Interruptions are expensive, not notifications.** Only for something needing immediate attention,
  and only the CoS may interrupt. An interruption must carry a DECISION (something only the human can
  do or approve now), never just information. One-tap "worth it / not worth it" on every interruption;
  the CoS tracks its false-interruption rate and learns from it.
- **Everything that can wait goes into the CoS briefing,** at a cadence the user agrees (e.g. morning
  and evening, mid-day, morning only). Briefings carry suggested COURSES OF ACTION (one-tap choices),
  not tasks. Tasks are done by Tams.
- **The do-it-yourself rule for Tams:** if it is policy-aligned, auditable, and reversible or
  pre-approved, the Tam does it. It asks the human only for what only the human can do or approve.
- **No orphan Tams.** Every Tam is an AI teammate with a human boss. Infrastructure/background
  automations report to the Tamam platform admin. When a boss leaves or changes role, their Tams pause
  until the CoS reassigns them.
- **The CoS manages and coaches the team:** daily coaching of each Tam against its stated objective
  and metrics, toward the desired improvement vector; suggests hire / fire / change. Coaching uses
  outcome evidence + the boss's feedback (guard against metric gaming); a Tam cannot rewrite its own
  mandate — changes to its instructions are proposals its boss approves. Every Tam carries one
  headline metric: boss attention cost per outcome.

## 2026-11-27 (Dubai): Grok Bot desktop findings folded into wireframe v3

Observed in the shipped Grok Bot Linux app (Electron 1.3.0 on big-owl2): a primary Bot as the main
proactive point of contact coordinating other Bots; create-a-teammate with per-Bot configuration;
chat-created recurring routines; async task threads and Bot-to-Bot exchanges; graduated action
permissions; notifications on completion/waiting. Adopted:
- CoS + specialist Tam faces in the notch with live status; compact task peek, no interruption.
- Specialist chat scoped to the Tam; CoS one click away.
- Create a Tam by description with boss, scope, permissions, autonomy, objective, metrics and
  notification rules in the proposal itself.
- Tam-to-Tam exchanges as inspectable objects with actor-by-actor evidence and cost.
- Decision-only CoS interruption with worth-it rating.
- CoS team/coaching roster with objective, evidence, per-Tam notification policy, attention cost
  per outcome, and hire/fire/change suggestions.
Files: brand/mockups/wireframes-v3.html and v3/step-0..6.png.

## 2026-11-27 (Dubai): spatial working memory becomes the surface (wireframe v4)

After Scott Jenson's KDE 2026 talk (transcribed via Groq Whisper), the surface is re-framed from
discrete modes/states to ONE continuous spatial field. Three Jenson concepts adopted:
1. **Spatial memory** — objects live in a loose, organic layout; placement IS memory; drag-to-edge
   shrinks-and-docks, center = working focus, edge = periphery; "legible at every size, never
   blur-and-scale." The notch and the focused workspace are THE SAME object at different zoom.
2. **Associative memory** — the system groups related objects ("this week", "what you need now")
   so your context is already gathered; you don't reconstruct it.
3. **Episodic memory** — attention SIGNALS (dwell, mark, dismiss, copy/paste boolean), never content;
   plain math, privacy by design; feeds the CoS briefings and worth-it ratings.
Explicitly rejected (Jenson's warning): "understand-the-screen-to-chat-with-it" — a chatbot over a
frozen desktop is the anti-goal; Tamam's desktop/notch is the memory system, Tams read from it.
Artifact: brand/mockups/wireframes-v4.html (interactive: click-to-zoom, drag-to-park), served live at
the shell dev server. Replaces the v3 three-state (ambient/briefing/interrupt) navigation as the model.

## 2026-11-27 (Dubai): Censor/Auditor ("Cop") + space↔team decoupling

Security model ("Abu Dhabi police"): three layers — inline censor (quiet-by-default, Jev + local DLP),
delayed random re-review (weighted-random, variable rate, re-samples in hindsight context), and the
escalation cop (full assessment → resolution to the principal). Hard rule: no human override of a
categorically forbidden action (the principal cannot authorize a "hack"); the auditor reports to the
PRINCIPAL, independent of the CoS/operational Tams; every decision hash-chained. Spec:
docs/architecture/censor-auditor-spec.md.

Space ↔ team: DECOUPLED (option b). A SPACE = bundle of object-references + the chat + context
("what we are looking at"); a TEAM = a named set of Tams ("who is here"). Orthogonal: point any
team at any space without rebuilding either; both switchable/creatable/modifiable. CoS is global,
never a team member. Object model: Object (file/note/link/chat/flow/deck/source-pointer) vs Bundle
(=space, a contextual reference-group, not an owning folder); an object may belong to many bundles —
same pointer model as the brain.

## 2026-12-28 (Dubai): UI structure pivot — conventional assistant-ui workspace (GrokBot-like)

After adopting assistant-ui for the chat (commit 656a190) the bespoke spatial field (notch /
object cards / sliding sheet, ~380 lines of hand CSS) was still the thing we were fighting. Dante:
"don't want to fight the UI … maybe a clone of grokbot … definitely assistant-ui." Decision: **pivot
the shell to a conventional workspace** — left rail (team / space / Tam roster + a "needs you" card)
+ header (CoS presence + team/space/brain scope chips) + the assistant-ui Thread as the whole main
surface. All shadcn/assistant-ui components, one skin (Ledger). The spatial-field concept (Jenson
working-memory, notch↔workspace zoom) is NOT abandoned as an idea — it is parked: the notch survives
as the header's CoS presence + `needs-you` badge, and the object field can return later as a
briefing source, but we stop hand-rolling the canvas and let assistant-ui own thread/tool/stream
state. Net: ~380 lines of bespoke CSS deleted (TeamNotch/TeamShelf/ObjectField/Sheet removed), the
shell is now four small files (App/Rail/Header + styles.css) over owned components.
