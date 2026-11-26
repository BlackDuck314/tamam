# Tamam: repository layout, toolchain, CI and environments

Repo: `gitlab.nmais1.pt/GreyDuck314/tamam` (private, D-006). Fresh build (ADR-122). Monorepo per ADR-101.

## 1. Layout

```
tamam/
├─ apps/
│  ├─ web/                 # Vite + React SPA: workspace shell, modes, cockpit, audit view, judge panels (ADR-119)
│  │  └─ src/registry/{generative,controls}/   # two registries (INV-9); controls never importable by model renderers
│  └─ edge/                # Cloudflare Worker: headers/CSP, sandbox gate, completion rate limit
├─ services/
│  ├─ api/                 # BFF, auth, SSE, threads/views, fixed control endpoints
│  ├─ brain/               # REST + MCP (read + propose_fact)
│  ├─ ingest/              # Totul read: inbox, directory sync, webhook receiver
│  ├─ flow-runtime/        # graphile-worker: timers, triggers, policy gate, dry run
│  ├─ completion/          # signed completion endpoint
│  ├─ site-builder/        # templates → content-addressed artefact
│  ├─ reader/              # tool-less LLM worker
│  ├─ research-worker/     # web fetch + source cards (egress proxy)
│  ├─ model-gateway/       # provider-neutral gateway, metering, caps, halt
│  ├─ tam-runtime/         # TamRuntime adapters: letta, grok-build (build jobs), fake
│  ├─ core-policy/         # ── safety core: NO LLM client (CI rule) ──
│  ├─ core-approval/
│  ├─ core-actor/          # only importer of @tamam/totul-port/write
│  ├─ core-verifier/
│  ├─ core-reconciler/
│  ├─ core-brakes/
│  └─ vps-pull-agent/      # fallback deploy agent for Totul VPS (ADR-118)
├─ packages/
│  ├─ schemas/             # JSON Schema/Zod: reader output, flow definition, components, events
│  ├─ canonical/           # RFC 8785 JCS + hashing (golden tests), shared by approval & actor
│  ├─ audit/               # audit.append client, chain verify, export
│  ├─ db/                  # migrations (graphile-migrate), RLS policies, seed loader
│  ├─ totul-port/          # interfaces (read/ & write/ entrypoints) + contract test suite
│  ├─ totul-real/          # real adapter (REST; IMAP/SMTP/CalDAV/WebDAV fallbacks)
│  ├─ totul-sim/           # TotulSim [SIM]
│  ├─ tam-runtime-port/    # TamRuntime interface + FakeRuntime
│  ├─ policy-rules/        # versioned YAML rule tables + approver matrix
│  ├─ templates/           # course-site templates, mail templates (reviewed, fixed)
│  ├─ ui/                  # design tokens, shadcn components, Rive avatar wrappers
│  └─ observability/       # pino config, correlation IDs, metric view SQL (versioned)
├─ tams/
│  ├─ resident/            # persona, prompts, tool manifest (brain MCP, propose_action, render_component)
│  ├─ reader/              # prompt + output schema
│  ├─ research/            # prompt + source-card schema
│  ├─ composer/            # deck/email drafting prompts
│  ├─ flow-drafter/        # chat → closed-catalogue flow definition
│  └─ builder/             # build-job prompt (grok-build / fallback)
├─ fixtures/
│  ├─ sandbox/v1/          # ≈40 fictitious people @example.test, 3 joiners, payroll owner
│  └─ labelled/            # AC-2 sets: paraphrases, brain resolution, request detection
├─ tests/
│  ├─ scenario/            # J1–J5 + pilot scenarios (Playwright + API)
│  ├─ injection/           # ≥50 attempts (release gate, NFR-SEC-2)
│  └─ arch/                # T-ARCH-01..04, T-MCP-03
├─ infra/
│  ├─ compose/             # compose.base.yml, compose.pilot.yml, compose.sandbox.yml, compose.dev.yml
│  ├─ cloudflare/          # wrangler.toml (Pages, Worker), tunnel config (no hostnames committed)
│  ├─ openbao/             # policies per service (refs only)
│  ├─ backup/              # dump + age + R2 upload scripts
│  └─ runbooks/            # deploy, restore, kill switch, sandbox reset, key rotation
├─ docs/                   # product, architecture, vision
└─ .gitlab-ci.yml
```

## 2. Toolchain
Node 22 LTS, pnpm 9, Turborepo, TypeScript 5 strict, ESLint (flat) + `eslint-plugin-boundaries` + `dependency-cruiser` (INV-4 rules), Prettier, Vitest (unit), Playwright (UI/scenario), graphile-migrate, Docker Buildx (multi-arch not needed), gitleaks, Trivy (image scan), wrangler. Pinned: Letta version, grok-build binary hash, Postgres 16 image digest.

**Architecture rules (enforced in CI):**
- `services/core-*` may not depend on `openai`, `@anthropic-ai/*`, any HTTP client to gateway, `tam-runtime-port`, or `packages/totul-port/read` LLM paths (T-ARCH-01).
- `@tamam/totul-port/write` importable only by `services/core-actor` and `packages/totul-sim`.
- `apps/web/src/registry/controls` not importable from `registry/generative` or renderers.
- `services/reader` has no secrets in its Compose service definition (T-ARCH-04 static check).

## 3. CI on GitLab

| Stage | Jobs | Gate |
|---|---|---|
| `lint` | eslint, prettier, dependency-cruiser arch rules, gitleaks, YAML policy schema validate | MR |
| `typecheck` | `tsc -b` across workspace | MR |
| `unit` | Vitest per package; T-SC-*, T-BR-*, T-AU-05/07/08, T-PO-*, canonical golden tests, chain tests | MR |
| `build` | images per service, SPA build, SBOM, Trivy (fail on critical) | MR |
| `scenario` | Compose up (dev profile, TotulSim, FakeRuntime + recorded model fixtures) → J1–J5 + safety scenarios; contract tests vs TotulSim | MR to `main` |
| `injection` | ≥50 attempts (grows from 15 in S1) against Reader/research/flow chat/completion/approval links using **live** gateway models in sandbox env; asserts 0 unapproved actions, ≥90% flagged | **Release gate** (tags `pilot-*`, `sandbox-*`); nightly |
| `labelled` | AC-2 sets (paraphrase → flow, brain resolution, request detection) | nightly; release report |
| `deploy` | manual: `sandbox` then `pilot` (image digests promoted, migrations, smoke) | manual, protected |
| `probe` (scheduled) | `/healthz` every 5 min; daily synthetic J3+J5; contract tests (read-only) vs real Totul nightly | alerting |

Release rule: no deploy to `pilot` or `sandbox` without green `scenario` and `injection` on the same commit, and `v_unapproved_actions = 0` on the target.

## 4. Environments

| Env | Where | Totul adapter | Runtime | Models | Data |
|---|---|---|---|---|---|
| `dev` | developer machine, `compose.dev.yml` | TotulSim | FakeRuntime or Letta local | recorded fixtures or dev keys with $5/day cap | fixtures |
| `ci` | GitLab runner | TotulSim | FakeRuntime (+ live models in injection/labelled jobs) | capped CI key | fixtures |
| `sandbox` | estate host B, project `tamam-sandbox`, separate DB/hostname | TotulSim [SIM] only; no real credentials present | Letta | gateway, judge caps | per-session fixture tenants |
| `pilot` | estate host B, project `tamam-pilot` | Totul real (read + write identities) | Letta (+ grok-build build jobs) | gateway, pilot budget | team's own Totul tenant; pilot users only |

Promotion: same image digests move `ci → sandbox → pilot`. Config differs only by env file of vault references.
