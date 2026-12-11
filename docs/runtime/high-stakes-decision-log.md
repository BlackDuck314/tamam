# High-stakes decisions — logged for Dante (autonomous session 2026-12-10 →)

Dante asleep; Daedalus working autonomously with instructions: make LOW-stakes calls on my own,
LOG high-stakes ones here and ask when he returns, and keep going on non-dependent work.

## Log
_(empty — nothing yet)_

### 2026-12-10 (autonomous, ~20:30 UTC)
- **Tam identity: separate Letta agents vs shared-agent conversations.** DECISION (I made it, low-cost,
  reversible): **separate Letta agents** — one agent per Tam (CoS + each specialist), each with its own
  memory/persona, matching the ADR and the product model. Rationale: `letta agents create` is cheap and
  it IS the correct model; a shared-agent-conversations shortcut would need rewriting later for no real
  saving. Flagged for Dante's confirmation, not blocking.
- **Letta version 0.34.71 is live again** (the earlier "broken" self-update was a half-download; this
  0.34.71 works — headless turn + agents list both succeed on this host). Noting it, not re-fighting
  version management mid-run.

### 2026-12-10 (autonomous, ~20:45 UTC) — RUNTIME PORT RECONCILIATION (high-stakes, needs Dante)
- Found `packages/tam-runtime-port` + `services/tam-runtime` from the OLD sprint: a well-built seam for the
  PRE-PIVOT model (one resident Tam per user, thread-centric, GenSpec generative registry, Verifier-driven gold).
  The NEW model (teams-of-Tams, spaces/bundles, the sheet, cop-in-front) overlaps on "thin adapter + model-only-
  proposes-action" but diverges on data shape (threads vs spaces, one-Tam vs team roster).
- I did NOT force one into the other. Logged as the single most important open design decision after the pivot:
  **do we (a) extend the existing port contract to the new model (keep its normalize/propose_action invariants,
  add spaces + team roster + sheet stream), or (b) write a new v2 port for teams/spaces and let the old one be
  legacy?** My recommendation: (a) — extend, keeping the safety normalization; it's less throwaway and the
  invariants still hold. BLOCKED the shell→runtime wiring on this until Dante weighs in (it's cheap to decide,
  expensive to redo).
- Meanwhile I proceeded on NON-DEPENDENT work (inline censor, cop modal, recipes model, simulated adapters).

### 2026-12-11 (~04:15 UTC) — consolidated: what Daedalus needs from Dante on return
**A. Runtime port (the one real fork, blocks the Tams).** Extend the old `@tamam/tam-runtime-port`
(thread-centric, single-Tam) to the new model (teams-of-Tams + spaces + the sheet stream), keeping
its normalize/propose_action invariants — OR write a v2 port and let the old one be legacy.
My rec: EXTEND. One word ("extend"/"v2") unblocks S1-03/04.

**B. Visual pass needs your eyes + a vision model.** Rive Tam avatar art (joint), and the exact
token hexes for Ledger/Graphite/Foundry/Dusk. I'll switch /model to a vision model when you want
the QA done together.

**C. Confirm the low-stakes calls I already made (all reversible):**
- Tam identity = separate Letta agents per Tam (CoS + specialists).
- Ledger = default skin; Graphite/Foundry/Dusk ship alongside.
- Conservative delayed-re-review launch (credential/external-send/LLM-action only).
- Briefing = morning + evening.

**D. Demo format (for the 28-Dec milestone):** recorded video vs. live walkthrough? (Affects S5
polish effort.) Deferred until the canary runs.

### 2026-12-11 (~13:45 UTC) — Self-contained Tamam cell (decided with Dante)
- Dante: Tams get their OWN server, OWN brain, fully self-contained — no tether to Daedalus's brain /
  the estate `ai-staff` brain. A tether is bad on security + cleanliness + originality.
- Architecture (recorded in model.c4): ONE Tamam server (Docker cell) = own Postgres (brain store) +
  own brain engine (fresh scoped tenant) + own Letta App Server (CoS + specialist Tams) + own API/cop.
  Shell points at it over AppServerTam. Estate = dev tooling only.
- Direction: "propose with logic and common sense" — I had over-offered optional reuse; self-contained is the answer.

### 2026-12-11 (~13:55 UTC) — Deployment target DECIDED (Dante)
- Host: **Kiruna** (100.96.253.17). Shape: **Docker Compose stack** (one cell, private network):
  tamam-postgres (brain store) + tamam-brain (knowledge engine, scoped tenant) + tamam-letta
  (own App Server, CoS + specialist Tams, model routing → DeepSeek) + tamam-api (AppServerTam seam + cop).
- Sequence: build + prove the cell on social02 FIRST (build/verification only), then `docker compose
  up -d` on Kiruna verbatim. Repo source of truth: deploy/compose.yaml (to be written).

### 2026-12-11 (~15:15 UTC) — EPIC-BRAIN fork DECIDED: C, CLARIFIED
Dante: 'c is migrate the brain, not the existing ai-staff. The brain is GLOBAL and should adapt to any Tamam structure the user creates, not hardcoded to my ai-staff setup.'

Corrected meaning: extract the brain KERNEL (generic graph: knowledge_nodes/edges + brain_spine trust tiers + hash-chained audit + pointers + embeddings) as its OWN generic schema + thin engine, with NO ai-staff tenant/RLS/federation/harness coupling. The graph is domain-agnostic: a Tamam user's teams/spaces/facts are typed nodes/edges, not a hardcoded domain model. NOT 'copy the 201 migrations' (that's the ai-staff instance), NOT 'import ai-staff zteam' (that's the monolith it was wrongly built inside).

### 2026-12-11 (~18:55 UTC) — name collision found (flag, not block)
A pre-existing `services/brain` (old S1-07 scaffold: REST + read-only MCP + Totul directory sync)
already claimed the package name `@tamam/brain`. My new generic kernel should NOT squat the same
name; I put the kernel in `packages/brain` as a SEPARATE `@tamam/brain-kernel` (or rename the
legacy one). Flagged for a cleanup pass: the legacy `services/brain` is pre-pivot (Totul-specific
directory sync) and belongs in the archive. Not blocking the kernel build.
