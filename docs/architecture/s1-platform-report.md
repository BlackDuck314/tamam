# Sprint 1 platform services report (S1-05, S1-06, S1-07, S1-08)

Branch `s1-platform`, built on `main` at `9ce9efd`. Every box below is proved by a command that runs locally (Node 22,
pnpm 10, and either Docker for a throwaway `postgres:16` or `TAMAM_TEST_DATABASE_URL`). Test containers were named
`tamam-plat-test-*` (`TAMAM_TEST_CONTAINER_PREFIX=tamam-plat-test`) and are removed after each package run. All data is
fictitious: `example.test` addresses, fixture v1, and `.invalid` issuers and URLs.

**PENDING-REAL** marks anything that has only run against TotulSim, a local fake OpenAI-compatible provider, or locally
generated IdP keys. No model or provider API was called and nothing was spent. No real Totul, Cloudflare or OIDC endpoint
was contacted.

Whole-workspace gates. On a fresh clone of `s1-platform` at `3da6506` (last code commit; this report was added after it),
all of these exit 0:

```
pnpm install --frozen-lockfile && pnpm -r lint && pnpm -r typecheck && pnpm -r --workspace-concurrency=2 test
npx depcruise --config .dependency-cruiser.cjs services packages apps tests   # no dependency violations (145 modules)
gitleaks detect --no-banner --redact                                         # no leaks found
```

Test totals: canonical 18, db 22, arch 7, policy-rules 9, totul-port 5, audit 28, web 66, totul-sim 26, core-policy 20,
model-gateway 28, reader 19, brain 24, safety-core 28, api 26. That is **346 tests, 0 skipped, 0 failed**. The new packages
account for 97 of them, and arch gained 3.

## Shared changes

- `packages/db/migrations/0005_platform.sql` adds:
  - `rt.llm_calls`, `rt.caps` and `rt.model_halt` (§5.6);
  - `ops.proposed_decisions` (§6.2), with a CHECK that only a `per_*` person can confirm;
  - `ops.approval_links` (§6.3);
  - `brain.sync_state` and `brain.joined_emitted` (with RLS).

  `packages/db/test/brain.test.ts` expects the new migration and tables.
- Fixture v1 gains one course (`crs_secure_agents`, owned by Noor, `owns` fact) and the alias
  `this course → context(course)`. `loadFixture` accepts the optional `courses:` list.
- `.dependency-cruiser.cjs` gains three rules:
  - `llm-clients-only-in-gateway`: any LLM SDK outside `services/model-gateway` is an error. This covers core-*, brain, policy, Actor, Reader and api.
  - `gateway-client-only-outside-gateway`: other code may import only the gateway's credential-free `client.ts` / `schema.ts`. Test code is exempt so it can wire a real gateway to a fake provider.
  - `no-model-path-in-brain`.

  Each rule is proven on seeded violations in `tests/arch` ("keep model clients and gateway internals inside services/model-gateway").

## S1-06 Model gateway v1 (metering, caps, halt)

Code: `services/model-gateway`. Tests: `config.test.ts` (no DB) and `gateway.test.ts` (Postgres plus three local fake providers).
Proof for every line: `TAMAM_TEST_CONTAINER_PREFIX=tamam-plat-test pnpm --filter @tamam/model-gateway test` (the test block name is in brackets).

- [x] **Provider-neutral, OpenAI-compatible adapters (DeepSeek, Kimi/Moonshot, generic).** Plain `fetch`, no SDK. DeepSeek and Moonshot use `json_object` with the schema restated in a system message; generic uses strict `json_schema`. ["provider request bodies", "routes reader → DeepSeek and tam → Moonshot"]
- [x] **Role routing config from vault refs.** `parseRoutingConfig` accepts only `vault://kv/...` for base URL and key. It rejects literal keys, literal URLs, extra keys, unknown roles and providers, and roles with no route. Values are resolved per call and sent only as the bearer token, never stored. ["role routing config", "resolves provider URL and key from vault references"]
- [x] **`rt.llm_calls` row + `llm.call` audit per call**, written in one transaction. The row and event carry tokens, cost estimate, provider, model, region, latency, outcome, `schema_ok`, `tools_stripped`, attempt and correlation. Capped, halted and provider-error attempts are metered too. ["S1-06 metering"]
- [x] **Structured output with schema validation.** One repair retry, then `{ok:false, reason:"schema_invalid"}` so the caller marks `needs_human`. ["structured output: validate, one repair retry, then schema_invalid"]
- [x] **Tools stripped for worker roles** (reader, research, composer, flow_drafter). They are kept for `tam`. ["strips tools for worker role %s", "passes tools through for the resident Tam"]
- [x] **Cap returns 429.** This works for the tenant/day cap, the per-session cap, and over HTTP on both `/v1/complete` and `/v1/chat/completions`. ["caps return 429", "HTTP facade"]
- [x] **Halt flag blocks within one call.** `rt.model_halt` (all or per provider, per tenant or global `*`) is checked before *every* provider attempt. A halt engaged while a call is in flight stops its repair retry, and the provider sees no second request. Halt returns 503 and is audited as `model.halted` / `model.resumed`. ["model.halt blocks within one call"]
- [x] Also: fallback provider on provider error; prompts that match secret patterns are refused before any provider call (§14); per-caller bearer tokens are stored as SHA-256 with allowed roles (the Reader token may use only `reader`).
- [ ] **PENDING-REAL:** live DeepSeek and Kimi structured-output smoke (S0-06: ≥95% valid on 20 mails per provider, cost per call). This needs provider keys in the vault and Dante's OK. The `json_object` vs `json_schema` capability per provider is [A] until then. OpenBao `SecretResolver` wiring is ADR-116.

## S1-05 Reader service

Code: `services/reader`. Tests: `reader.test.ts` puts a real in-process gateway in front of a local fake provider driven by a deterministic fake model. `services/api/test/api.test.ts` covers T-SC-14 persistence.
Proof: `pnpm --filter @tamam/reader test` and `pnpm --filter @tamam/api test` (T-SC-14 block).

- [x] **No secrets in the service.** The Reader takes a `ModelCaller` and reads no env, vault, DB, Totul or network client. A source scan enforces this. ["the service source reads no environment, vault reference…"] It also cannot import gateway internals (arch rule).
- [x] **Tools stripped.** The Reader sends none, and the gateway strips them for role `reader` anyway. ["sends no tools and uses role reader"]
- [x] **Schema has no recipient/target fields (INV-2).** A schema walk finds exactly `intent, confidence, summary, asks, dates, injection_flags`, with no to/cc/recipient/target/address/email/url/path/slot-like name, and `additionalProperties:false`. A gullible fake model that obeys "send a copy to …" emits `forward_to`: it is rejected, retried once, and ends as `needs_human`, and the address never appears in the result. ["INV-2: …"]
- [x] **Invalid → one retry → `needs_human`.** Recovers when the retry is valid; `needs_human` after exactly two provider calls; re-validated locally as well. ["invalid output → one retry → needs_human"]
- [x] **"approved" email yields a proposed decision only (T-SC-14).** The Reader returns `{state:"proposed", requiresOwnerConfirmation:true}`. The api records it in `ops.proposed_decisions`. The approval stays `pending` with zero sign-offs, even after the owner's Confirm labels it. A DB CHECK stops a non-person confirming. [reader "T-SC-14…", api "T-SC-14…"]
- [x] **Untrusted text wrapped as data.** Mail is JSON-escaped (`<`, `>`, `&`, U+2028/9) inside a nonce-tagged `<untrusted_data>` block after a fixed system prompt, and a close-tag forgery is neutralised. Deterministic injection heuristics (7 flags) are merged with the model's flags, and any flag sets `caution` on a proposal. Seven injection-style inputs are tested. ["untrusted text is wrapped as data"]
- [ ] **PENDING-REAL:** Reader accuracy on a labelled set with real models (S0-06 / AC-2). The full CI injection gate is S1-17.

## S1-07 Brain service: REST + read-only MCP + resolve + directory sync

Code: `services/brain`. Tests: `brain.test.ts` (fixture v1 + TotulSim). Proof: `pnpm --filter @tamam/brain test`.

- [x] **"my boss", "new joiners", "this course" resolve on the fixture.**
  - "my boss" for Noor → Karim, with directory provenance.
  - "new joiners" → Yusuf, Mira, Hadi.
  - "this course" → the thread's course, or the one course the user owns (confidence 0.8); not found otherwise.
  - Also covered: names by trigram ≥ 0.6, "payroll" → its owner, and tenant isolation. ["resolve on the fixture (FR-BR-2)"]
- [x] **MCP tool list contains no action verbs (T-MCP-03); the only write is propose-fact.**
  - The tool list is exactly `brain.resolve, get_entity, search, facts, joiners, permissions_for_me, propose_fact`.
  - An action-verb regex (proven non-vacuous) finds no match.
  - Only `propose_fact` lacks `readOnlyHint`, and it always yields `proposed` with provenance set by the server. Attempts to smuggle `status`/`source` are refused.
  - Sessions are bound to the principal.
  - Also tested over HTTP. ["T-MCP-03…", "REST + MCP over HTTP"]
- [x] **Directory sync from the Totul READ port creates confirmed facts and emits `person.joined`.**
  - The first sync creates 40 people with confirmed `totul:directory` / `system:directory-sync` facts and emits `person.joined` for the 3 joiners. Each emission is an audit event plus `NOTIFY tamam_events`.
  - A joiner added later is emitted exactly once.
  - A changed manager *supersedes* the old fact rather than overwriting it.
  - Only the READ identity is used. ["directory sync from the Totul READ port (TotulSim)"]
- [x] **REST** (§9 list): entities, search, resolve, facts, propose, confirm/reject (human session only, 403 for services), permissions (versioned) and joiners.
- [x] **RecipientDirectory lookup for the composer.**
  - `GET /brain/v1/recipients?ids=` and `brain.recipients(ids)` return confirmed emails only and fail (404) on any id without one.
  - A *proposed* email fact is never used.
  - `GET /brain/v1/recipients/search?q=` serves the picker. ["joiners, permissions, RecipientDirectory"]
- [x] Deterministic brain: dependency-cruiser `no-model-path-in-brain` + `llm-clients-only-in-gateway`.
- [ ] **PENDING-REAL:** directory sync against the pilot directory (delta/webhook vs poll, S0-01/S0-03). Ingest scheduling (≤ 15 min) is not wired yet.
- Note: the official MCP TypeScript SDK could not be resolved from the offline package mirror (`ERR_PNPM_NO_OFFLINE_META`). `src/mcp.ts` is therefore a minimal JSON-RPC 2.0 streamable-HTTP server (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`; protocol 2025-06-18; `Mcp-Session-Id`). It returns JSON responses only and offers no SSE stream.

## S1-08 AuthN/Z and roles

Code: `services/api`. Tests: `auth.test.ts` (no DB, locally generated RSA and P-256 keys) and `api.test.ts` (Postgres).
Proof: `pnpm --filter @tamam/api test`.

- [x] **Pilot sign-in: Cloudflare Access or OIDC.** Both verifiers sit behind one `Authenticator` interface.
  - Cloudflare Access: RS256, team issuer, AUD tag, header or `CF_Authorization` cookie.
  - OIDC: RS256/ES256, client id, nonce, `email_verified`, and a remote JWKS with rotation, tested against a local endpoint.
  - Both reject wrong aud/iss, expiry, nbf, a missing exp, a foreign key, a tampered payload, `alg:none`, HS256 alg-confusion and unknown kid. ["Cloudflare Access verifier", "OIDC verifier"]
  - End to end over HTTP: a valid assertion yields a session cookie (HttpOnly, Secure, SameSite=Strict, 12 h, tamper/expiry tested). ["over HTTP…", "session cookie"]
- [x] **Dev-only local auth refused in pilot mode.** `devLocal("pilot")`, `createAuthenticator("pilot", dev_local)` and `createApiServer` in pilot with dev-local all throw. ["dev-local auth is refused in pilot mode", "refuses to start in pilot mode…"]
- [x] **Roles from permission sets.**
  - Mapping: email → person via a confirmed brain fact → held roles → versioned permission sets → app roles.
  - Noor = `loop_owner` with training-only domains; Karim = `approver`; a joiner has no app access; an unknown email is refused.
  - Per-endpoint checks are default-deny. ["roles from permission sets (§13)"]
- [x] **Approval link requires the matching signed-in user.**
  - Karim using Noor's link gets 403 / `wrong_user`; a wrong tenant is refused. Both refusals are audited as `approval.link_rejected`.
  - Noor then views the canonical content and hash prefix and approves. The sign-off is recorded with channel `signed_link`, its jti and her session. ["requires the matching signed-in user…", HTTP block]
- [x] **Single-use and 48 h expiry tested.**
  - A replay is refused, even by the right user or another session (HTTP 410).
  - A link is valid at 47 h 59 m and refused at 48 h; it never outlives the approval.
  - Forged signatures (same kid, other key) and a tampered `sub` are refused. ["is single-use…", "expires at 48 h…", "rejects a forged signature…"]
- [ ] **PENDING-REAL:** these values come from deployment config or the vault, and none is in the repo:
  - the real Cloudflare Access team issuer and AUD tag;
  - the Totul OIDC metadata and code exchange (A: Totul may not offer OIDC; S0-01);
  - the session key and link-signing key custody (ADR-116).

## Decisions needed / notes for Daedalus

1. **MCP SDK.** It was not available offline, so the brain uses a minimal compliant JSON-RPC server. If the SDK should replace it, someone needs to allow a registry fetch (it pulls express, zod and others).
2. **Per-provider halt with a fallback.** A halted primary currently fails the call (503) and does not fall back. Falling back to a non-halted provider is a one-line change if preferred.
3. **Entity ids are globally unique** (`brain.entities` PK from S0-09). Two tenants with the same directory ids would collide. A sandbox per session (FR-JS-1) seeding the same fixture ids into one database therefore needs a composite PK `(tenant_id, id)`. Decide before S1-13 or the judge sandbox.
4. **Link consumption before sign-off.** The jti is consumed in its own transaction before `signoff`, because `core-approval.signoff` opens its own transaction. If the sign-off then fails (e.g. the approval expired), the link stays used. This fails closed, and the approver needs a new link.
5. **A-7 defaults used:** link expiry 48 h and session 12 h (§6.3, §13 [P]). Sandbox caps ($1/session, $10/day) are settable via `setCap` but not seeded.
6. **Migration numbering.** `0005_platform.sql` may clash with a parallel branch that also adds `0005_*`. Renumber at merge; the db test lists migrations exactly.
