# @tamam/audit

Hash-chained, insert-only audit log (INV-10, FR-SC-8, solution-architecture §5.5).

- `append(client, input)` must run inside the caller's transaction (enforced with a SAVEPOINT), so
  the audit event commits or rolls back with the state change. It locks the tenant's chain head
  (`audit.head`, advisory xact lock), computes
  `hash = SHA-256(prev_hash || JCS(row without hash))` with `@tamam/canonical`, and inserts through
  the SECURITY DEFINER `audit.insert_event`, which re-checks the head. Services hold EXECUTE on
  those functions only, never INSERT/UPDATE/DELETE on the table.
- UPDATE, DELETE and TRUNCATE are rejected by triggers (which also bind the owner) and by grants.
- Message bodies go to `audit.bodies` (redactable); only `body_sha256` is in the chain.
- `verifyChain(client, tenant)` / `verifyEvents(events, { startSeq, startPrevHash })` detect edited,
  re-hashed, deleted or reordered rows and a flipped `sim` flag.
- `toJson`/`toCsv` exports; `fromJson`/`fromCsv` read them back for offline verification.

Schema lives in `@tamam/db` (`migrations/0002_audit.sql`). Tests: `pnpm test` (unit chain tests plus
Postgres tests in a throwaway container).

Known limit: the database trusts the client-computed hash (JCS is not available in SQL); a wrong
hash is caught by verify, not at insert. A scheduled chain-verify job (not yet a backlog item) should close the window.

## Scheduled chain verification (S1-22)

`runChainVerifyJob(client)` re-verifies every tenant chain as `tamam_auditor`, records `ops.chain_verifications`, raises a
critical `audit.chain_tamper` row in `ops.alerts` and calls `onAlert` on failure. CLI: `pnpm --filter @tamam/audit chain-verify`
(env `TAMAM_DATABASE_URL`; exit 0 ok, 2 tamper, 1 error). Scheduled by the `chain-verify` CI job (pipeline schedule, every 15 min).
