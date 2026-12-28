# Tamam — what's ours vs what we leverage (loot Rakazo, keep the secret sauce)

Status: PLAN for Dante (2026-12-28). Author: Daedalus. Not yet built.

## The insight (Dante, locked)

The harness and UI were never the innovation. The innovation is:

1. **The brain** — a typed knowledge graph with trust + provenance, not chat memory.
2. **The security / cop** — fail-closed broker over every action.
3. **The vault** — no standing credentials; JIT, scoped, expiring grants.
4. **Approvals + the human in command** — a Tam is a role with a human boss; autonomy is earned.
5. **The adaptive human in the loop** — attention is the scarce resource; the system briefs, the
   human decides.

Everything else — the chat, the bots, the routines, the computers, the integrations, the
web/desktop/mobile clients, the skin — is commodity, and we loot it.

## Part 1 — What we LEVERAGE (stop building, adopt)

| Piece | Source | License | Why we take it |
|---|---|---|---|
| Workspace / harness | **Rakazo** (elie222/rakazo) | Apache-2.0 | Bots, group chat + @mentions, routines, sandboxed computers, thousands of integrations + MCP + OpenAPI, sign-in, audit UI, web/desktop/mobile clients. The whole surface we've been stubbing. |
| Agent runtime | Rakazo's **Pi** (`pi-agent-core`) | (in Rakazo) | Already inside the harness — one less thing to run. (Decision D1.) |
| UI components + skin | **assistant-ui** + **shadcn/ui** + Tailwind | MIT | Rakazo already ships these (`ui-tokens`, `ui-web`); we skin to Ledger. |
| Model | **DeepSeek** | — | "Any model, your own keys" (OpenAI-compatible endpoint). |

**What this replaces of our bespoke work:** the self-contained cell (`tamam-postgres/brain/letta/api/shell/tunnel`),
the assistant-ui shell we just built, and `tamam-api`. The *code* of the brain kernel, the cop, and
the vault is NOT thrown away — it becomes the plug-ins below.

## Part 2 — What is OURS (the secret sauce, built once and plugged in)

Honest accounting — three of these are hard, novel, code-level; two are product/design thesis
layered on top of Rakazo's built-ins.

### 1. The Brain — typed knowledge graph (hard, ours)
Rakazo's memory is markdown notes ("one fact per line"). Ours is a **graph**:
- nodes/edges with **trust tiers** (human-confirmed → agent-guessed → quarantine → soft-flag),
- a **hash-chained provenance spine** (every claim's origin and revision auditable),
- **gap discovery** (role-policy vs inventory → "no security training for this role"), and
- facts that another Tam can **reuse**, with the *why* recorded.
- **Plug-in:** Rakazo's "external memory provider" seam (deep) or an MCP tool `brain`
  (`recall` / `propose_fact` / `promote`). v1 = MCP tool; memory-provider later (D2).

### 2. The Cop — fail-closed broker (hard, ours)
Rakazo has approval cards, a secret filter, and autonomy modes. Our cop is a **typed decision
layer** in front of every consequential action:
- local DLP → Jev judge → verdict `ALLOW / TRANSFORM / CONFIRM / APPROVE / DENY`,
- **fail-closed** on dangerous action classes,
- **no human override of a categorically-forbidden action** (not CoS, not Tams, not Dante) — the
  lever is changing policy, itself a logged act,
- **weighted-random re-review** (airport-style hindsight re-sampling, catches threshold-gaming).
- **Plug-in:** an MCP `cop` gate wrapping the tools a bot may use; the approval card becomes the
  escalation surface.

### 3. The Vault — JIT credential authorization (hard, ours)
Rakazo encrypts connector credentials at rest but grants them as standing secrets. Ours is **JIT**:
- no standing credentials for any Tam,
- approve → Infisical issues a **scoped + time-to-live** secret → act → **auto-expire + audit**,
- the cop's `approve` is the JIT trigger; the vault is the enforcement.
- **Plug-in:** Rakazo connector/secret resolution replaced by a `vault` broker (MCP/OpenAPI).

### 4. Human in command (thesis, layered on Rakazo)
A Tam is a **role, not a persona** — owner, scope, permissions, autonomy
(watch → suggest → act-with-approval → act-alone), kill switch, no orphan Tams. Rakazo already
has bots-manage-bots + autonomy modes; our value-add is the **policy**: the CoS is the only
interrupter, approval is always framed as a decision (rule + sender + deadline), and risk
acceptance can never override a hard deny (cop).

### 5. Adaptive human in the loop (thesis + one small module)
Attention is the scarce resource. Ours: **attention signals, never content** (dwell/copy/mark/
dismiss), feeding the CoS's briefings (morning/evening) vs interrupts (decision-only, one-tap
"worth it / not worth it"). Maps onto Rakazo's routines (briefings) + approval cards (interrupts);
the new bit is the **episodic signal store** and the CoS coaching loop.

## Part 3 — Target architecture (Rakazo as the shell, three plug-ins inside)

```
                        ┌─────────────────────────────────────────┐
  web / desktop / mobile│           RAKAZO (harness)              │
  ────────────────────▶ │  bots · groups · routines · computers   │
                        │  integrations · sign-in · audit UI      │
                        │            (Apache-2.0, looted)         │
                        └───────┬──────────────┬──────────────────┘
                                │ MCP / OpenAPI│ memory-provider seam
                     ┌──────────▼──┐  ┌────────▼────────┐  ┌─────────────┐
                     │   COP       │  │     BRAIN       │  │    VAULT    │
                     │ DLP→Jev→    │  │ typed graph +   │  │ Infisical   │
                     │ broker,     │  │ trust + proven- │  │ JIT grants  │
                     │ fail-closed │  │ ance + gaps     │  │ (no standing)│
                     └─────────────┘  └─────────────────┘  └─────────────┘
                          ▲ our code (from the bespoke cell, kept as packages)
```

Rakazo is the only thing the judge sees as "the product"; the brain/cop/vault are the invisible
moat inside it. Same rule as always: **self-contained on one host (Kiruna)**, nothing shared with
the estate `ai-staff` brain.

## Part 4 — Phases

- **P0 (this week, for the 4 Jan submission):** stand up Rakazo on Kiruna; configure the Tamam
  story (CoS as the managing bot + specialist Tams; Ledger skin; DeepSeek); prove `brain` recall +
  `cop` approval + `vault` JIT grant as MCP tools. Demo = "the team of Tams with the brain, the
  cop, and the vault inside a self-hosted workspace."
- **P1 (post-submit → May judge sandbox):** deep integration — brain as the memory provider, cop
  as the approval gate, vault as the credential backend; CoS briefing routine + attention-signal
  store; Ledger polish.
- **P2 (later):** Totul adapter (real tenant), the flow editor story, the attention-spatial field
  returns as a briefing source only if it earns it.

## Part 5 — Open decisions (need Dante)

- **D1 — runtime:** Rakazo's Pi (recommended — already inside) vs keep Letta Tams.
- **D2 — brain depth for v1:** MCP tool (fast) vs memory-provider (deep). Recommend MCP for the
  demo, provider for the judge-sandbox phase.
- **D3 — the bespoke cell:** park it (keep the brain-kernel/cop/vault code as the plug-ins; leave
  the Letta/API/shell off) — confirm nothing in it must stay live for the demo.
- **D4 — hosting:** Rakazo + brain/cop/vault sidecars on Kiruna; domain stays `app.tamamagents.ai`.
- **D5 — the old assistant-ui shell:** superseded by Rakazo's web app. Keep the Ledger skin tokens
  as the skinning input; retire our `apps/shell`.

## Part 6 — The honest risk

Adopting Rakazo ~6 days out is a real bet. It gets a *credible, complete-looking* demo far faster
than finishing our stub (routines, computers, integrations, mobile we don't have), but it is a
re-skin + re-integration under deadline. The mitigation: Rakazo's installer is one command, its
seams (MCP/OpenAPI/memory-provider) are the same interfaces our brain/cop/vault already speak, and
we prove each plug-in in isolation before the demo. The alternative — ship our stub and adopt
Rakazo after — is lower-risk but weaker. **Recommendation: adopt Rakazo now (P0), keep the brain/
cop/vault as the moat.**
