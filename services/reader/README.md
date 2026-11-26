# @tamam/reader

Reader service (S1-05; FR-SC-1, FR-SC-9, INV-2, INV-3, T-SC-14). Untrusted mail text in, schema-valid structured output out.

- No secrets, no env, no store, no network client: it is handed a `ModelCaller` (the gateway client, scoped to role `reader`).
- No tools are sent; the gateway also strips tools for role `reader`.
- `READER_OUTPUT_SCHEMA` has no recipient/address/target/URL field and `additionalProperties: false` (INV-2).
- Untrusted text is JSON-escaped inside a nonce-tagged `<untrusted_data>` block after a fixed system prompt.
- Invalid output → the gateway's one repair retry → `needs_human`. The Reader re-validates locally as well.
- approve/reject → `ProposedDecision {state: "proposed", requiresOwnerConfirmation: true}` only; the api records it
  (`ops.proposed_decisions`) and only an owner's fixed-control Confirm acts on it (T-SC-14).
- Deterministic injection heuristics are merged with the model's flags; any flag sets `caution` on a proposal.

Tests: `services/reader/test/reader.test.ts` (real gateway + local fake provider + deterministic fake model).
PENDING-REAL: labelled-set accuracy on DeepSeek/Kimi (S0-06, ≥95% schema-valid) needs provider keys and Dante's OK.
