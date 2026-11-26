# @tamam/core-reconciler

Safety-core service (scaffold, S0-07). No LLM client may be imported here: enforced by
`.dependency-cruiser.cjs` rule `inv4-no-llm-client-in-safety-core` and ESLint `no-restricted-imports`.
Implementation lands in Sprint 1 (see docs/architecture/backlog-sprint0-1.md).
