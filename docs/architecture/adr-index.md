# Tamam: ADR index (ADR-101 onwards)

Date: 27 Nov 2026. Owner: Daedalus. Labels: **[P]** needs Dante's approval · [TEAM] engineering call · [A] assumption. ADR-001..013 (PRD v0.9) are superseded by this series; carried decisions are noted. The runtime decision lives in `adr-runtime.md` and is referenced as ADR-107.

| ADR | Decision | Status |
|---|---|---|
| ADR-101 | TypeScript monorepo (pnpm + Turborepo, Node 22), one language across web, services, MCP. Carries v0.9 ADR-001. | [TEAM] |
| ADR-102 | Postgres 16 single store; schemas per concern (brain, ws, flow, ops, audit, rt); `tenant_id` + RLS (not schema-per-tenant). | [TEAM] |
| ADR-103 | graphile-worker for durable timers, schedules and core queues. Carries v0.9 ADR-003. | [TEAM] |
| ADR-104 | Insert-only hash-chained audit, bodies outside the chain, daily anchors off-host. Carries v0.9 ADR-004. | [TEAM] |
| ADR-105 | Frontend on Cloudflare Pages + small Worker; backend on one estate host via Cloudflare Tunnel; Docker Compose. | **[P]** |
| ADR-106 | Host choice: estate host B (4c/7G) for pilot + sandbox; estate host A as DR target and overflow by stop rule. | **[P]** |
| ADR-107 | Tam runtime behind `TamRuntime` port: Letta resident Tams + grok-build build worker (see adr-runtime.md). | **[P]** |
| ADR-108 | Own thin model gateway; OpenAI-compatible providers (DeepSeek/Kimi class); self-hosted vLLM as optional sovereignty path; spend caps. | **[P]** (spend/providers) |
| ADR-109 | Totul adapter port split per capability and per read/write identity; TotulSim behind the same interface; protocol fallbacks. | [TEAM] |
| ADR-110 | Brain = relational entities + provenance facts in Postgres; deterministic resolution (aliases + pg_trgm); MCP read + propose_fact only. Carries v0.9 ADR-005/006. | [TEAM] |
| ADR-111 | Policy as versioned YAML rule table incl. role domain allow-lists. Carries v0.9 ADR-013. | [TEAM] |
| ADR-112 | Seals over RFC 8785 canonical JSON + SHA-256; Ed25519 op envelopes; EdDSA single-use approval links (48 h). | [TEAM] (48 h default: [P] via OQ-D2 set) |
| ADR-113 | Per-joiner HMAC completion tokens with single-use replay cache. | [TEAM] |
| ADR-114 | SSE (not WebSocket) for UI streaming; Postgres LISTEN/NOTIFY as the event bus. | [TEAM] |
| ADR-115 | AuthN: Totul OIDC if available, else Cloudflare Access OTP + app session; roles from brain permission sets. | **[P]** |
| ADR-116 | Secrets in self-hosted OpenBao; vault references only in config; sandbox has no Totul credentials. | [TEAM] (unseal-key custody **[P]**) |
| ADR-117 | Sandbox isolation: separate Compose project, DB and hostname; session tenants via RLS; same image digests as pilot. | [TEAM] |
| ADR-118 | Course-site deploy: Totul VPS via API; fallback our signed-manifest pull agent on the VPS; never non-Totul hosting for the pilot. | **[P]** (OQ-D4) |
| ADR-119 | SPA (Vite + React) with assistant-ui, OpenUI (read-only registry), shadcn/Radix, Motion, Rive, xyflow; no SSR. Carries v0.9 ADR-009 re-scoped. | [TEAM] (licences A-9) |
| ADR-120 | Observability = audit-derived SQL metric views + structured logs + external probes; no Prometheus/Grafana on the host. | [TEAM] (alert channel **[P]**) |
| ADR-121 | Backups: nightly age-encrypted dumps to Cloudflare R2; RPO 24 h / RTO 2 h to host A. | **[P]** (R2 account use) |
| ADR-122 | Fresh build; estate systems are tooling only, never runtime. Carries v0.9 ADR-012. | [D] via D-002/originality rule |
| ADR-123 | Separate Totul read and write identities; write identity only in the Actor; mTLS service identities on core-net. Carries v0.9 ADR-010. | [TEAM] (Totul identity creation needs Valentin) |
| ADR-124 | Native agent secrets vault: per-Tam OpenBao KV namespace + per-Tam AppRole, resolved through the TamRuntime port and injected as `$NAME` env refs, like Grok Bot's agent secret store. | [D] requirement · [TEAM] mechanism |

---

### ADR-101 TypeScript monorepo
- **Context:** web, MCP server, services and shared JSON schemas; 8 build days to freeze.
- **Decision:** pnpm workspaces + Turborepo, Node 22 LTS, TS strict; Zod/JSON Schema shared in `packages/schemas`.
- **Alternatives:** Python services + TS UI (two toolchains, schema drift); Bun (Letta uses it, but less CI maturity for us).
- **Consequences:** package boundaries let CI enforce INV-4 (no LLM client in `services/core-*`).

### ADR-102 Postgres with RLS
- **Context:** judge sessions create tenants on demand; reset < 10 s; one transaction for state + audit.
- **Decision:** one DB per environment; `tenant_id` everywhere; RLS; per-service DB roles.
- **Alternatives:** schema-per-tenant (v0.9 ADR-002; slow to create/drop per judge session); graph DB for brain (more moving parts).
- **Consequences:** reset = targeted deletes; RLS bugs become isolation bugs → T-J-06 isolation test is a release gate.

### ADR-103 graphile-worker
- **Context:** week-1/week-3/monthly timers, exactly-once across restarts (FR-RT-2).
- **Decision:** graphile-worker with `job_key` = idempotency key; transactional enqueue.
- **Alternatives:** Temporal (heavy for host B); BullMQ+Redis (non-transactional, extra container).
- **Consequences:** timers fire at-least-once; exactly-once by step-state transaction + Actor unique key.

### ADR-104 Hash-chained audit
- **Context:** INV-10, AC-7, 90-day body retention.
- **Decision:** as v0.9 ADR-004; plus daily anchors to R2 and a GitLab repo.
- **Alternatives:** ledger DB; plain append-only.
- **Consequences:** per-tenant seq lock serialises audit writes per tenant (acceptable at pilot scale).

### ADR-105 Cloudflare + tunnel + one host [P]
- **Context:** D-007; free tier preferred; Postgres, timers and long-lived agents do not fit Workers free tier.
- **Decision:** static SPA on Pages, a small Worker for headers/gating/rate-limit, everything stateful on one host via Tunnel, Compose.
- **Alternatives:** all-serverless (Workers + D1 + Durable Objects: CPU limits, no Letta, rewrite of graphile timers); Kubernetes (overkill).
- **Consequences:** single host SPOF (R17) mitigated by DR to host A.

### ADR-106 Host B [P]
- **Context:** host A 8c/15G (11 GB free) runs 17 estate containers; host B 4c/7G idle.
- **Decision:** host B, budget ≈7 GB (solution-architecture §16.1); host A = DR/overflow.
- **Alternatives:** host A (more headroom, shared blast radius and contention with estate, weaker originality separation); split pilot on A / sandbox on B.
- **Consequences:** tight RAM (R15); S2 load test stop rule moves to A with cgroup caps.

### ADR-107 Runtime [P]
- **Context/Decision/Alternatives:** see `adr-runtime.md` (Letta resident + grok-build build worker; Letta-only fallback).
- **Additional consequence here:** all safety and scenario tests run against a `FakeRuntime`; the runtime decision is off the S1 critical path for the safety core.

### ADR-108 Model gateway [P]
- **Context:** D-004; FR-RT-5/6; structured output for Reader/flow drafter; sandbox caps to May 2027.
- **Decision:** own gateway (OpenAI-compatible), role routing, JSON-schema validation, tool stripping, metering, caps, halt flag. Providers: hosted DeepSeek-class and Kimi-class APIs; self-hosted vLLM optional.
- **Alternatives:** LiteLLM proxy (Python container, broader than needed; acceptable fallback); direct SDK calls (no central caps/kill switch).
- **Consequences:** **Dante approves** providers, data-region disclosure and caps ($1/session, $10/day sandbox; pilot budget).

### ADR-109 Totul port per capability
- **Context:** API unknown until 28 Nov (D-010); brochure suggests REST+OpenAPI+webhooks and standard mail/calendar client compatibility.
- **Decision:** separate read/write interfaces per capability; TotulSim; contract tests; protocol fallbacks (IMAP/SMTP/CalDAV/WebDAV/poll/pull agent).
- **Alternatives:** single generated OpenAPI client used everywhere (leaks write capability into readers).
- **Consequences:** more interfaces; capability gaps degrade one feature only.

### ADR-110 Brain
- **Context:** FR-BR-1..7, INV-14, harness-agnostic access.
- **Decision:** entities + facts with provenance/status; `v_confirmed_facts` is the only policy grant; MCP read + `propose_fact`.
- **Alternatives:** embeddings retrieval (non-deterministic in policy path); Letta memory as brain (runtime-coupled).
- **Consequences:** resolution quality depends on alias curation; measured on 20-item labelled set (AC-2).

### ADR-111 Policy YAML
- **Context/Decision:** as v0.9 ADR-013, extended with role domain allow-lists and FR-SC-12 approver matrix.
- **Alternatives:** OPA/Rego (another language to review in the window).
- **Consequences:** policy changes are reviewed MRs; activation by IT admin CLI.

### ADR-112 Seals and signatures
- **Decision:** JCS canonical payload → SHA-256 seal; approval issues Ed25519 op envelopes the Actor verifies; approval links EdDSA JWT, single-use `jti`, 48 h, sign-in bound.
- **Alternatives:** HMAC envelopes (shared key between approval and actor weakens separation).
- **Consequences:** canonicalisation library must be identical in approval and actor (shared `packages/canonical`, golden tests).

### ADR-113 Completion tokens
- **Decision:** HMAC-SHA256 per course version key; `jti` replay cache; 120-day expiry.
- **Alternatives:** joiner accounts on course site (needs Totul SSO on VPS); asymmetric tokens (unneeded: verifier = issuer).
- **Consequences:** course sites stay static; only one form allowed.

### ADR-114 SSE
- **Decision:** SSE + LISTEN/NOTIFY. **Alternatives:** WebSocket (bidirectional not needed; mutations are POSTs). **Consequences:** simple tunnel/proxy behaviour; resume via `Last-Event-ID`.

### ADR-115 AuthN [P]
- **Context:** no Microsoft identity; approver identity must be proven for links.
- **Decision:** Totul OIDC if spec offers it; else Cloudflare Access OTP (≤50 users free) + app session.
- **Alternatives:** own magic-link/passkey auth (more code, more risk); shared passwords (no).
- **Consequences:** Dante approves using Cloudflare Access on the pilot hostname and the identity claim we disclose.

### ADR-116 OpenBao
- **Decision:** OpenBao, AppRole per service, refs only. **Alternatives:** SOPS-encrypted env files (no per-service access audit); estate Infisical (violates estate-as-tooling-only). **Consequences:** unseal key custody **[P]**: proposed Dante + Heph, offline.

### ADR-117 Sandbox isolation
- **Decision:** separate project/DB/hostname; RLS session tenants; no real credentials present. **Consequences:** FR-JS-2 "same code" proven by identical image digests.

### ADR-118 Course-site deploy [P]
- **Decision:** Totul VPS API → else pull agent verifying Actor-signed manifests; no non-Totul hosting for pilot. **Alternatives:** publish on Cloudflare Pages (OQ-D4: needs Dante). **Consequences:** a small agent we run on the Totul VPS; disclosed.

### ADR-119 UI stack
- **Decision:** seed UI stack + xyflow; SPA; two registries. **Consequences:** affectUI Pro items excluded; licence check per component (A-9).

### ADR-120 Observability
- **Decision:** audit-derived metrics, pino logs, GitLab-scheduled probes, alerts via email + Telegram. **Alternatives:** Prometheus/Grafana/Loki on host (RAM on host B). **Consequences:** alert channel/owner **[P]**.

### ADR-121 Backups [P]
- **Decision:** nightly age-encrypted dumps + anchors to Cloudflare R2. **Alternatives:** host A disk (same estate, OK as second copy). **Consequences:** needs a Cloudflare R2 bucket on the team account (no spend under 10 GB) — Dante approves the account use.

### ADR-122 Fresh build — carried; no new body.

### ADR-123 Identities
- **Decision:** Totul read identity (ingest/verifier/reconciler), write identity (actor only); mTLS on core-net; DB role per service. **Consequences:** Valentin must create two identities with the narrowest scopes Totul allows (spike S0-02).

### ADR-124 Native agent secrets vault
- **Requirement (Dante, [D]):** the platform must ship a native, integrated agent secrets vault, "just like Grok Bot" — every Tam holds its own named secrets (API keys, tokens for the systems it acts on), injected by name at runtime, never in code, prompts, logs or the brain.
- **Context:** ADR-116 puts *platform* secrets in OpenBao (per-service AppRole). That does not cover per-agent secrets: a Tam is an agent with its own credentials, and those must be first-class, harness-agnostic and platform-owned — not something each harness stores its own way (Letta agent secrets, grok secrets) and not the estate's Infisical (ADR-122: estate is tooling only).
- **Decision:** extend the self-hosted OpenBao with a per-Tam KV namespace `kv/tams/{tam_id}/` and a per-Tam AppRole scoped to that namespace only. The TamRuntime resolves `tam://` references from the Tam's manifest, fetches the values and injects them as `$NAME` environment references into the harness process — mirroring Grok Bot's agent-secret-store pattern. Harnesses never receive vault tokens; they receive only the already-resolved `$NAME` refs they are declared to use.
- **Alternatives:** estate Infisical (rejected: ADR-122); per-harness native secret stores (rejected: not platform-native, breaks harness-agnosticism); env files in the repo (rejected: ADR-116, no audit).
- **Consequences:** Tam manifest declares `secrets: [NAME, ...]`; the runtime enforces that a Tam can only resolve names it declares. Per-Tam namespace gives audit and per-agent revocation. Builds on ADR-116's unseal-key custody [P] and reuses the same vault, so no new infra. NFR-SEC-3 and the gitleaks/log-redaction controls now also cover per-Tam secrets.

## ADRs needing Dante [P]
ADR-105 (hosting shape), ADR-106 (host B), ADR-107 (runtime), ADR-108 (model providers, caps, sovereignty spend), ADR-115 (Cloudflare Access / identity), ADR-116 (unseal key custody), ADR-118 (deploy fallback, OQ-D4), ADR-120 (alert channel/owner), ADR-121 (R2 for backups).
