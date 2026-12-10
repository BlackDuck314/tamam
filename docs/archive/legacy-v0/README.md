# Legacy v0 — superseded 2026-12-10

This directory is an ARCHIVE of the first Tamam direction: the Totul-tenant / M365 shared-folder
access flow, the judge sandbox, and the "one flow" Championship scope (PRD v0.9, Sprint 0/1 backlog,
ADR-101..124). It is kept as history, NOT as the current plan.

On 2026-11-27/12-10 the product was rebuilt from the ground up around:
- a workspace of **spaces** (bundles of object-references + a chat + context) and **teams of Tams**
  (CoS + specialists), decoupled from each other;
- an **attention-directed notch + sliding sheet** as one continuous spatial field (Scott Jenson's
  "working memory" model), with the human's attention as the scarce resource;
- **Letta-only runtime** (the brain as memory; Tams as Letta agents), replacing the Letta+grok-build
  split;
- a **censor/auditor "cop"** (three-layer, quiet-by-default) in front of every prompt/action.

The safety architecture that carries forward (Actor with no LLM, deterministic policy, one-tap
approval, Verifier, hash-chained audit, injection gate) is preserved and re-specified under the new
model; see docs/architecture/current/ and DECISIONS.md.

Original docs moved here untouched, for reference only. Current source of truth: see the new plan.
