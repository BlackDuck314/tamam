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
