# @tamam/brain

Brain service (S1-07; FR-BR-2/5/6/7, INV-8, T-MCP-03; solution-architecture §9). Deterministic: no model path
(dependency-cruiser `no-model-path-in-brain`, `llm-clients-only-in-gateway`).

- `createBrain` — resolve (alias → resolver function → id → trigram ≥ 0.6 → candidates), entities, facts, joiners,
  versioned permission sets, `rolesOf`, `personByEmail`, and the **RecipientDirectory** (`recipients(ids)` = confirmed
  emails only, fails on any id without one; `searchRecipients(q)` for the composer's picker).
  Resolver functions: `manager_of(current_user)`, `joiners(window=Nd)`, `role(rol_x)`, `context(course)` ("this course":
  thread context, else the single course the user owns at confidence 0.8).
- Writes: `proposeFact` (always `proposed`, provenance-checked), `decideFact` (signed-in person only). All audited.
- `syncDirectory` — Totul READ port `changesSince` → entities + confirmed facts (`totul:directory`, `system:directory-sync`),
  changed values superseded not overwritten, `person.joined` audit event + `NOTIFY tamam_events` once per joiner.
- `createBrainServer` — REST `/brain/v1/...` (§9 list + `/recipients`, `/recipients/search`) and MCP at `/mcp`.
- MCP: the official SDK is not in the offline mirror, so `src/mcp.ts` is a minimal JSON-RPC 2.0 streamable-HTTP server
  (`initialize`, `ping`, `tools/list`, `tools/call`; protocol 2025-06-18; session header). Tools: `brain.resolve`,
  `brain.get_entity`, `brain.search`, `brain.facts`, `brain.joiners`, `brain.permissions_for_me`, `brain.propose_fact`.

PENDING-REAL: directory sync runs against TotulSim; the real Totul delta/webhook mapping depends on S0-01/S0-03.
