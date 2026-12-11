# Censor / Auditor ("Cop") — prompt & action risk spec

Status: decided in principle (Dante + Daedalus, 2026-11-27). "Abu Dhabi police" model.
Principle: walls/static isolation are not the primary defense for prompt injection (content-shaped
attacks); the real defense is detect → assess → decide, in real time AND delayed, with an
independent auditor that reports to the PRINCIPAL, not to the CoS or operational Tams.

## The three layers

### 1. Inline censor (always-on patrol, quiet-by-default)
- Every intake (chat / email / WhatsApp / Telegram / file / tool result) is scored by a decision
  model (Jev / TypeSafe, and local DLP BEFORE any external endpoint so a secret is never sent to
  find out it is a secret).
- Below threshold → pass with a log line only (quiet). Above threshold → immediate flag + "the cop
  materializes." This is the only synchronous cost on the hot path; everything else is off-path.

### 2. Delayed random re-review (the airport random check)
- Re-samples PAST intakes on a VARIABLE, weighted-random schedule — not a fixed cadence (a fixed
  schedule is learnable).
- Weighted by risk, not uniform: prompts that touched credentials, external sends, LLM-generated
  actions, or store/escalate are re-sampled far more often than a "summarize this document."
- Re-review happens in a DIFFERENT context than intake: with knowledge of what actually happened
  downstream (the action ledger), so it catches threshold-gaming and hindsight ("looked fine at
  intake, turned out to be exfiltration once the referenced file moved").
- The uncertainty ("this may be re-examined later, by an unknown standard, at an unknown time") is
  itself a deterrent.

### 3. Escalation cop (the traffic-stop you didn't see coming)
Triggered by an inline threshold breach OR a delayed-review finding:
- Full assessment of content + context + actor + destination + available tools.
- Proposes a resolution to the PRINCIPAL via modal/overlay:
  BLOCK (forbidden category) · BLOCK + safe alternative · QUARANTINE for inspection ·
  ASK (reversible risk needing explicit approval) · ALLOW (benign, logged).

## Hard invariants

1. **No human override of a categorically forbidden action.** The principal, the CoS, and all Tams
   are bound by the same deny. A "hack"/exfiltration/audit-bypass is refused even if the principal
   requests it. The principal's lever is to change POLICY (a separate, audited act), never to wave
   a single incident through.
2. **The auditor is independent of what it audits.** It reports to the principal, NOT the CoS or any
   operational Tam. Its verdicts come from the policy engine, not from the thing being checked.
3. **Human override is a choice AMONG the auditor's offers, bounded by policy** — accountability and
   discretionary calls belong to the human; a master key that defeats the auditor does not.
4. **Every decision is logged and hash-chained** (action ledger + audit chain), so the auditor's own
   independence is auditable: "was the cop ever overridden, and by whom?"

## Composition with what already exists (not a new apparatus)
- `jev_guard` / `jev_io_guard` — the inline scores and modes.
- `send_gate` — deterministic destination/content controls under the semantic layer.
- `state/action_ledger.jsonl` — the "what happened downstream" feed the delayed reviewer needs.
- The broker = the cop's execution seam: every LLM call and consequential action routes through it.

## Attention model (why quiet-by-default)
Abu Dhabi police: you never see them unless there's a reason. Low-risk passes silently (logged);
the moment risk crosses a threshold, the cop is loud. This matches "human attention is the scarce
resource" — surface a decision when there is a decision, never when there isn't.

## Authorization via JIT credentials (Infisical as the control plane) — 2026-12-11

Tams hold NO standing credentials. A Tam that needs to act on a system-of-record (LMS, helpdesk,
HRMS, ...) requests a JIT credential through the cop; the principal approves (the sheet's decision
card); Infisical issues a scoped, time-bound secret (TTL, e.g. 30 min, as the estate already does
for JIT sudo); the Tam acts; the credential auto-expires and the grant is audited.

This makes the "model can only REQUEST actions" invariant enforceable by construction: the Tam
physically cannot hold the credential to act until a human-approved JIT grant hands it one, scoped
and short-lived. The cop's `approve` decision IS the JIT-grant trigger; the vault IS the enforcement.

Consequence for the cell: the vault (scoped Infisical in Kiruna) is not just secret storage but the
authorization control plane — approval flow + JIT issuance + revocation. Folds into EPIC-COP and EPIC-DEPLOY.
