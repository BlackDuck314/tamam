# @tamam/core-policy

Deterministic policy engine v0 (S1-02). No LLM client may be imported here: enforced by `.dependency-cruiser.cjs`
rule `inv4-no-llm-client-in-safety-core` and ESLint `no-restricted-imports`.

- Rules: `@tamam/policy-rules` (`rules/v1.yaml`), strictly parsed, versioned by SHA-256.
- `evaluate(rules, ctx)` is pure. Order: refused domains (payroll, finance, hr_record, access_rights) → permission set
  (domain, action type) → rule table (most restrictive recipient class) → default deny.
- `decide(client, rules, req)` runs as `tamam_policy` (sees only `brain.v_confirmed_facts` and `brain.v_permission_sets`),
  resolves approvers (`owner`, `manager(owner)`, `role(..)`) from confirmed facts, and writes `ops.decisions`
  (policy version + permission-set version) plus `policy.decided` / `policy.refused` in the same transaction.
