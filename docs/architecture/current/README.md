# Current architecture — source of truth (rebuilt 2026-12-10)

This directory holds the CURRENT model, rebuilt from the ground up after the pivot from v0.

- `model.c4` — the living architecture (likec4 DSL): the workspace shell, spaces, teams of Tams,
  the brain, the Tam/Letta runtime, and the censor/auditor (cop). This is structural truth.
- `censor-auditor-spec.md` — the three-layer security model (lives one level up).
- `adr-runtime.md` — runtime decision (Letta only, lives one level up).

Legacy v0 lives in `docs/archive/legacy-v0/` (superseded, history only).
