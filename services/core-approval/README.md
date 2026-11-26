# @tamam/core-approval

Approval service v0 (S1-03). No LLM client (`inv4-no-llm-client-in-safety-core`, ESLint `no-restricted-imports`).

- `requestApproval` stores the exact canonical mail `{from,to,cc,subject,body}` and seals `mailContentHash` from
  `@tamam/totul-port`, so approval, Actor and Totul share one hash. Recipients must equal the decided recipient ids' confirmed emails (INV-2).
- `signoff` records each approver (fixed control or signed link); the last approval seals; expiry is enforced.
- `issueOpEnvelope` signs an Ed25519 op envelope (`svc:core-approval`) for a sealed, unexpired approval; `exp` never outlives the seal.
- Every state change is audited in the same transaction.
