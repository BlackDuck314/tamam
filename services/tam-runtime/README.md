# services/tam-runtime

Adapters behind `@tamam/tam-runtime-port` (S1-10):

- `LettaRuntime` (`src/letta.ts`): one Letta agent per user (found by tag, created once), turns streamed from
  `POST /v1/agents/{id}/messages/stream` (SSE), tool calls mapped to port events, interrupt via `/messages/cancel`.
  Tested only against a local fake Letta HTTP/SSE server (`test/fake-letta.ts`). **PENDING-REAL:** a pinned Letta
  server version, tool registration (MCP `propose_action` served by the api) and a live turn.
- `FakeRuntime` (`src/testing.ts`, export `./testing`): deterministic scripted scenarios for scenario tests and the
  web E2E. Never imported by a production entrypoint (dependency-cruiser `no-fakes-in-prod`).
