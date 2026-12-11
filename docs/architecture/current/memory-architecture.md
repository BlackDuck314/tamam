# Memory architecture — why brain, not naked Letta, not NVIDIA alone

Status: decided. Author: Daedalus (with Dante). Answers "does the brain earn its place vs Letta
native memory and vs NVIDIA Auto Ontology."

## The three layers
1. **Letta native memory** — per-Tam, conversational, unstructured (core memory blocks = persona/
   human; recall = archived message history; MemFS = git-backed Markdown). No entities, no trust,
   no provenance, no pointers, no cross-Tam sharing. Runtime memory = a per-agent cache.
2. **The brain** — Postgres knowledge graph: nodes (fact/decision/incident/lesson/procedure),
   edges (provenance + typed pointers to data owned elsewhere), trust tiers (propose → human-confirm
   → promoted), `probeable_state` vs `historical`, embeddings recall, shared across Tams. Source of truth.
3. **NVIDIA Auto Ontology** — a governed semantic map over STRUCTURED data (metrics/entities/
   relationships/how-to-calculate) for accurate text-to-SQL. Not memory; a governance layer for numbers.

## Permutations (the decision matrix)
- **A. Naked Letta** — fast, but no shared truth/trust/provenance/pointers; Tams diverge. Chatbot demo, not the product.
- **B. Letta + brain** — native memory (cache) + shared governed KG (truth). **This is Tamam.**
- **C. Letta + NVIDIA (no brain)** — good reporting, still no shared memory/trust; the "mind" is missing.
- **D. Letta + brain + NVIDIA** — the end-state; add NVIDIA via MCP for analytics later.
- **E. NVIDIA "as brain"** — a map of data, not memory. Category error; never.

## The load-bearing reason
Without the brain, every Tam claim is unsupported: nothing DERIVES "no security training for this
role" from role-policy vs inventory, records why it's true, lets another Tam reuse it, or marks it
human-confirmed vs agent-guessed. The brain turns the canary's gap-discovery from "plausible" into "true".

## Decision
- NOW: **B** — Letta + brain in the self-contained cell. Unchanged from ADR + PRD.
- LATER: **D** — integrate NVIDIA Auto Ontology as ONE scoped service (epic: analytics/reporting),
  via MCP, for the boss-dashboard (canary step 12) and future analyze-my-data flows.
- NEVER: C-as-the-whole, E.
