# @tamam/canonical

RFC 8785 (JCS) canonical JSON and SHA-256 helpers. Used by the audit hash chain now and by
approval seals / the Actor in S1-01 (same package on both sides, ADR-112).

Rejects NaN/Infinity, unsafe integers, `Date`, `bigint` so a value hashes identically after a
JSON or Postgres `jsonb` round-trip. Full golden-vector suite and Ed25519 seals land in S1-01.

`pnpm test` runs the unit tests (RFC 8785 ordering and number samples).

## Seal library (S1-01)
`@tamam/canonical/seal`: `contentHash` (SHA-256 over JCS), `signEnvelope`/`verifyEnvelope` (Ed25519 over
JCS of `{kid, iss, payload}`, verified against an explicit trust list and failing closed). The approval service signs
op envelopes with it and the Actor verifies them, both through this one package. Golden vectors: `test/golden.test.ts`.
