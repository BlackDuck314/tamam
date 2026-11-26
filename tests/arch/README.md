# @tamam/arch-tests

Architecture tests (T-ARCH-01 seed for INV-4 / INV-8).

- `pnpm lint` runs `depcruise` with the repo's `.dependency-cruiser.cjs` over `services packages tests`
  (fixtures excluded) and fails on any violation.
- `pnpm test` cruises `fixtures/seeded-repo/`, which contains deliberate violations (an `openai`
  import in `core-actor`, a `tam-runtime-port` import in `core-policy`, a `totul-port/write` import
  in `ingest`), and asserts each rule fires; then asserts the real workspace is clean.

The fixtures are excluded from ESLint, typecheck and the normal cruise.
