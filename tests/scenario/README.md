# tests/scenario

T-ARCH-03 seed (S1-10): the runtime scenario suite. Every scenario in `SCENARIOS_V1` (`@tamam/tam-runtime/testing`)
runs through the api's Tam hub (the same code that serves the dock's SSE stream) with policy on Postgres and fixture
v1, and is checked against expectations plus runtime-independent invariants:

- every turn ends; a runtime never emits `done`/`verified` (gold is Verifier-only);
- streamed specs are generative (`Gen*`), never controls; suggestions are `GenSuggestion` per thread;
- `propose_action` creates exactly one policy decision and never an approval, seal or Actor op.

The suite takes a runtime factory, so the same scenarios run on any adapter. Today: FakeRuntime.
**PENDING-REAL:** the same suite on LettaRuntime against a pinned Letta server and a live model.

Run: `pnpm --filter @tamam/scenario-tests test`.
