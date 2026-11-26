# @tamam/core-actor

Safety-core Actor (scaffold, S0-07). The only service that may import `@tamam/totul-port/write`
(rule `inv8-totul-write-only-in-actor`); no LLM client (rule `inv4-no-llm-client-in-safety-core`).
Sealed execution lands in S1-03.
