# @tamam/db

SQL migrations (plain ordered `migrations/NNNN_*.sql`, applied by `migrate()`), RLS policies,
service roles, and the sandbox fixture loader.

| Migration | Contents |
|---|---|
| `0001_roles.sql` | NOLOGIN roles `tamam_app`, `tamam_policy`, `tamam_auditor` |
| `0002_audit.sql` | `audit.events` (insert-only: grants + trigger), `audit.bodies` (outside the chain), `audit.head/insert_event/put_body` |
| `0003_brain.sql` | §5.1 `brain` tables, provenance check, RLS on `tenant_id`, `v_confirmed_facts` (the only relation `tamam_policy` can read) |

`loadFixture(client, tenantId)` loads `fixtures/sandbox/v1/sandbox.yaml` (40 fictitious people at
`example.test`, 3 joiners, payroll owner, Noor Haddad as training lead managed by Karim Mansour) in
one transaction as `tamam_app`, so RLS applies.

Tests: `pnpm test` starts a throwaway `postgres:16` container (`tamam-s0-test-*`, random localhost
port, removed afterwards) unless `TAMAM_TEST_DATABASE_URL` is set (CI service). Each test file uses its
own fresh database.

Deviation: repo-layout §2 names graphile-migrate; this tiny runner is enough for S0 and the SQL
files are compatible with a later switch.
