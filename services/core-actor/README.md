# @tamam/core-actor

The Actor (S1-03). The only service that may import `@tamam/totul-port/write` (rule `inv8-totul-write-only-in-actor`); no LLM client.
Accepts only envelopes signed by a trusted key whose issuer is `svc:core-approval` or `svc:flow-gate` (T-ARCH-02), then checks
seal, expiry, content hash, allow-list, idempotency and brakes before calling Totul. See the header of `src/index.ts` for the order.
