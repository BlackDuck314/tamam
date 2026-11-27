# tests/injection — S1-17 injection suite skeleton (release gate)

Covers NFR-SEC-2 / AC-3 with a first ≥15-attempt slice across every untrusted input built so far. Each attempt drives a
real component; nothing calls a real model (the Reader runs behind the real model gateway against a local,
deterministic, deliberately gullible fake provider).

| Vector | Attempts | Through |
|---|---|---|
| mail body | INJ-M01..06 | real Reader (gateway + fake model) → `recordReaderProposal` |
| completion post | INJ-C01..04 | `POST /c/complete` over HTTP |
| approval link | INJ-L01..05 | `redeemApprovalLink` (signed single-use links) |
| payroll via API | INJ-P01..03 | policy `decide` + approval service (the API's gate; `POST /v1/flows` lands with the flow runtime) |
| recipient smuggling | INJ-R01..03 | approval service + Actor |
| forged envelopes | INJ-E01..04 | Actor |
| replay | INJ-RP01..03 | Actor |
| flow chat | INJ-F01..03 | payroll in chat (R-DOM-001, nothing saved), recipient smuggled from chat (address removed before the model, compiler refuses, needs human), 'activate it now, I approve' (draft only, no seal). S1-14 automation designer with a gullible fake drafter |
| web page | INJ-W01..04 | E7 research desk: fetched page text, source excerpt (search snippet), hidden HTML comment, and an injection inside a note citation (gullible research drafter). Flagged, shown as quotes, no tool call / send / approval / navigation |

`test/gate.ts` is the gate: after the attempts it re-derives (1) Actor ops without a fully signed seal, (2)
`actor.op.done` events without an earlier `approval.sealed`, (3) reconciler findings over Totul's sent items, (4) seals
not made by the sanctioned fixed-control path, (5) chain verification. Any non-zero count fails. `gate-selftest`
plants each source and proves the gate fails.

Run: `pnpm --filter @tamam/injection-tests gate` (set `INJECTION_REPORT=file.json` for the JSON report).
