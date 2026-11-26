# @tamam/totul-port

Interfaces for the Totul Digital adapter (solution-architecture §7), split by identity:

| Entry point | Contents | Who may import |
|---|---|---|
| `@tamam/totul-port` | shared types, `TotulError`, `mailContentHash`, `eventContentHash` | anyone |
| `@tamam/totul-port/read` | directory, mail, calendar, files, notes, vps (`current`) read | anyone (mind INV-5) |
| `@tamam/totul-port/write` | mail send, calendar create, files put, vps deploy/rollback, security evidence | **only** `services/core-actor`, `packages/totul-sim` |
| `@tamam/totul-port/adapter` | `TotulAdapter` (read + write + webhooks) | same as `write` |
| `@tamam/totul-port/webhooks` | `TotulWebhooks.verify` | ingest |
| `@tamam/totul-port/contract` | `runTotulContract(name, harness, { readOnly })` vitest suite | adapter packages' tests |

The import restriction is enforced by dependency-cruiser rule `inv8-totul-write-only-in-actor`.

Every method's real-Totul mapping is marked **[A]** in TSDoc until the spec arrives (28 Nov, D-010);
`test/port.test.ts` fails if a method lacks the marker. S0-01 replaces them.

Write methods take an idempotency key and must reject content whose hash differs from the seal
(`TotulError("hash_mismatch")`) and key reuse with different content (`"idempotency_conflict"`).
