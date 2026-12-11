# Tamam — epics (post-pivot)

Status: current. Author: Daedalus. Mirrors PRD v1 §7. Each epic has a goal, the canary steps it
serves, and acceptance criteria. Used as the parent dimension for the backlog; the GitLab board
maps these to `~EPIC-*` labels.

## EPIC-SURFACE — the spatial field
The notch / object field / sliding sheet as ONE continuous attention surface (Scott Jenson
working-memory model), skin-driven and legible at every zoom.
- Serves canary steps: all (it is the shell the whole loop happens in).
- Accept: click-to-focus zoom, drag-sheet, team shelf, the scope gradient chip, 4 skins swap live.

## EPIC-ENGINE — essential editors + recipes
Native document/table/chart/flow editors + the recipe layer (consistent / correct / policy-aligned).
- Serves: steps 3 (ticket), 5–6 (research → author), 12 (dashboard).
- Accept: a document is authored via a policy-aligned recipe and cited to sources.

## EPIC-TEAM — teams of Tams
CoS + specialist Tams as roles with a human boss, scoped permissions, autonomy, notification
policy; decoupled from spaces; no orphan Tams; daily coaching.
- Serves: steps 2, 4, 10 (the Tams doing the work).
- Accept: switch a team, change who works a space, raise autonomy by evidence, kill-switch a Tam.

## EPIC-BRAIN — the brain as memory + index
Knowledge graph + provenance; typed pointers to data owned elsewhere; recall into any Tam; write
only via human-confirm/propose-fact.
- Serves: 2 (context), 4 (gap discovery via inventory), 9 (compliance state).
- Accept: the gap "no security training for this role" is found from role policy vs inventory.

## EPIC-COP — censor / auditor (security pillar)
Local DLP → Jev judge → broker decision; quiet-by-default; delayed weighted-random re-review;
escalation modal; no-human-override on forbidden actions.
- Serves: every step (in front of every prompt/action).
- Accept: an injected prompt is caught and the decision (block/ask/) is shown; a credential never
  leaves for an external judge.

## EPIC-RUNTIME — Letta Tams behind a thin adapter
AppServerTam over Letta's official App Server client; model routing; model/host as config.
- Serves: all steps (the runtime).
- Accept: the sheet's send → a real Tam streams a reply (proven live 2026-12-11, commit a8f7ba3).

## EPIC-FLOW — automation (the Power-Automate killer)
Chat-drawn flow editor; simulate (nothing sends); publish; objective-nudge; always-on governance.
- Serves: steps 10–11 (the reminder/escalation flow).
- Accept: a reminder flow is chat-drawn, simulated, published, and handed to a Tam.

## EPIC-ADAPTERS — external systems the brain points to
HRMS / helpdesk / LMS / compliance / BI ports — simulated for the canary, real later.
- Serves: 1, 3, 8–9, 12.
- Accept: every external side-effect goes through a typed adapter (simulated, swappable).

## EPIC-ANALYTICS (future, optional) — governed numbers
If/when the boss-dashboard (canary step 12) needs *accurate* text-to-SQL over real data, integrate
NVIDIA Auto Ontology as ONE scoped service via MCP — it complements the brain (memory) with a
semantic map over structured data (calculation rules, lineage, trust of numbers). Never a brain
replacement; the brain still owns the pointer "the dashboard lives here".

## EPIC-DEPLOY — self-contained cell (Kiruna)
One Docker Compose cell on Kiruna: tamam-postgres + tamam-brain + tamam-letta + tamam-api, private
network, nothing shared with the engineer's Letta or the estate ai-staff brain. Prove locally first,
then `docker compose up -d` on Kiruna verbatim.
- Accept: `deploy/compose.yaml` is the single source of truth; the letta leg boots, creates its own
  agents, serves over AppServerTam with capability-token auth, and streams a real turn.

## EPIC-BRAIN — OPEN DECISION: reuse estate engine vs purpose-built
[OPEN, consequential — Dante to decide] The estate brain is NOT self-contained: it imports
`ai-staff/src/zteam` and runs 201 migrations into `continuous_claude`. Options: (A) reuse that
engine into a fresh DB (fast, but couples Tamam to ai-staff internals), (B) write a purpose-built
minimal brain (nodes/edges/trust tiers/pointers/embeddings, reusing the *patterns* not the code —
slower, actually "ours"), (C) copy the schema (201 migrations) but write a thin own engine.
DECIDED 2026-12-11: **C** — extract the brain KERNEL as a GENERIC, global mechanism: a domain-agnostic graph (nodes/edges + trust tiers + hash-chained spine + pointers + embeddings) that adapts to any Tamam user structure, with NO ai-staff tenant/RLS/federation coupling. Thin own engine over a minimal own schema (NOT the 201 ai-staff migrations; NOT the ai-staff monolith).

## EPIC-COP (extended) — JIT credential authorization
No standing credentials for Tams. Approve → Infisical issues scoped+TLL JIT secret → Tam acts →
auto-expire + audit. The cop's approve is the JIT trigger; the vault is the enforcement. (2026-12-11.)
