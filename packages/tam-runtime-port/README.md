# packages/tam-runtime-port

The `TamRuntime` port (S1-10, ADR runtime §4 "thin runtime adapter"). The workspace talks to this port in the api, never
to Letta (or any harness) directly. Adapters: `services/tam-runtime` (`LettaRuntime`; `FakeRuntime` under `./testing`).

- One resident Tam per user (`ensureTam`).
- `send(turn)` yields a closed set of `TamEvent`s: `state` (never `done`: gold comes only from the Verifier, via the
  api), `token`, `component` (a generative spec), `suggestion` (the next-step card for a thread), `propose_action`
  (a typed REQUEST that the api turns into a policy decision; never an action), `end`.
- `normaliseEvent` is the gate every adapter output passes: unknown shapes are dropped, strings are capped.
