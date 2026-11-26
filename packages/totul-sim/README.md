# @tamam/totul-sim — TotulSim [SIM]

In-process simulator implementing the full `TotulAdapter` (`label: "SIM"`), seeded from
`fixtures/sandbox/v1/sandbox.yaml` via `seedFromFixture`.

| Capability | Sim behaviour |
|---|---|
| directory | list/get/changesSince; `control.addJoiner` adds a person and returns a signed `person.joined` webhook |
| mail | inbox/list/get/search; `send` checks the seal hash, is idempotent per key (conflicting reuse refused), delivers internally |
| calendar | free/busy from fixture + created events; `createEvent` checks seal, idempotent |
| vps deploy | allow-listed slots; writes `artefact.tar` + `CURRENT` under `<sitesDir>/<session>/<slot>/` (the `sim-sites` volume); rollback; url `/sim-site/<session>/<slot>/` |
| files / notes / evidence | minimal in-memory versions (allow-listed path prefixes for `put`) |
| webhooks | HMAC-SHA256 over `ts.raw`, 300 s window, replay rejection |

Every call (success or failure, incl. webhook verification) is recorded as a `SimCall` with
`sim: true` in `sim.calls` and passed to the optional `recorder` — wire it to `@tamam/audit`
`append(..., { sim: true })` (see `test/audit-recorder.test.ts`).

Tests: the shared contract suite (`@tamam/totul-port/contract`) plus Sim-specific tests.

Deviation from solution-architecture §7.2: state is in memory, not in Postgres `sim.*` tables yet;
the clock port and side-panel HTTP endpoints arrive with the sandbox (S1+).
