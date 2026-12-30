# Tamam — kanban

The columns are sprints; each card maps to an epic in [epics.md](epics.md). Tracked here until the
GitLab/GitHub board is wired; one brain line per closed card, docs updated in the same commit.

## Sprint 0 — Foundation (done)
- [x] Rakazo on Kiruna + DeepSeek + first bot + published at `app.tamamagents.ai` (2026-12-28)
- [x] Fork `elie222/rakazo` → `BlackDuck314/tamam`; rebrand "Rakazo"→"Tamam" + attribution (d71a7f2)
- [x] Legacy bespoke code saved on `legacy-bespoke` (frozen)

## Sprint 1 — Rebrand completion (in progress)
- [x] "Bot" → "Tam" in en / es / ar i18n catalogs + Lingui macros (fdca21f; identifiers/interpolation untouched)
- [~] Logo/wordmark → Tamam mark (Ledger) — placeholder wordmark added; full mark in Sprint 7
- [x] Mascot avatars: owner's Islamic-geometric family (Khatam/Thinker/Girih/Rosette) as the default avatar set (e1ee056) — idle/blink/gaze/done "Tamam!" gold-check
- [x] Tam style variants: Mascot / Matte / Minimal / Line / Original (f5b8c4b) + new-user default migration
- [x] Build our own image (`tamam-app:local`) + repoint Kiruna (RAKAZO_IMAGE=tamam-app, TAG=local) — branding live on app.tamamagents.ai
- [ ] Rotate dead `GIT_PAT` (BD314_GITPAT works)

## Sprint 2 — Brain MCP (foundation for everything)
- [x] Port brain kernel → `moat/` (kernel + Postgres store)
- [ ] Add taint-lineage edges (derived-from, label propagation) to the kernel
- [x] Wrap as Streamable HTTP MCP server (`brain_recall/remember/objects/get/promote`) — typechecks, proven vs pgvector
- [x] Register in Rakazo + prove a bot recalls — bot recalled a tier-1 brain fact via MCP ("Tamam brain is live", provenance intact)

## Sprint 3 — Knowledge Navigator drawer (done, first cut)
- [x] Right drawer UI — opens from the sidebar book button; lists brain objects, search (CSP: `RAKAZO_CSP_CONNECT_SRC=https://brain.tamamagents.ai`)
- [x] Select → bundle (shared store, persisted) + add-note (brain_remember)
- [~] Admit inputs — notes only; files/links/images/audio still to do
- [ ] Filter by kind/tag; `Mine / Organization` scoping

## Sprint 4 — Context injection (done, first cut)
- [x] Bundle → chips above the composer (removable, clear)
- [x] Grounded send — message text prefixed with a `<knowledge_bundle>` block (4k cap); brain_objects now returns body so the bundle grounds in it
- [x] Verified live: select → chips → send → Tam answers from the bundle
- [ ] Citations back to source items; `focus · bundle · brain` chip; `Mine / Org` filter

## Sprint 5 — Cop (SOA monitor) (in progress)
- [x] Port legacy cop → `moat/cop` (dlp · judge · broker) and `moat/cop-mcp` MCP server — live at `cop.tamamagents.ai` (`cop_review`, `cop_dlp`); registered in Rakazo
- [x] Verified: Tam called `cop_review` on a credential text → **block** (credential.openai_key, non-overridable, never sent to the judge); benign text → Jev judge → allow
- [x] `tamam-cop` AutoReviewProvider wired + VERIFIED live: benign review → reviewModel `tamam-cop` decision pass; injection text → decision **ask** ("hazards above action threshold: injection, policy") → approval card
- [ ] Tier 2 environment checks (URL / package / file verifiers)
- [ ] Taint-lineage edges in the brain kernel; strictest-wins across tiers

## Sprint 6 — Vault + Auditor
- [x] Auditor: moat/auditor/auditor.py — weighted hindsight re-sample of external_effects reviews → cop re-review → findings to the brain (hash-chained); cron daily 03:00 on Kiruna; ran: 3/6 sampled, 0 disagreements
- [x] Vault: Infisical wired (SECRET_STORE=infisical → estate keyvault, folder /tamam; verified a vault.put created a rakazo_… key in Infisical). Per-org project + JIT TTL grants still to do
- [x] Multi-org: brain tenancy per organization (x-tamam-org + x-tamam-key; org-level MCP registration; /api/tamam/brain proxy) — docs/multi-org.md

## Sprint 7 — Ledger skin + demo/deck
- [x] Ledger skin via `RAKAZO_THEME` (deploy/theme/ledger-theme.json, mounted `./theme:/theme:ro` via docker-compose.override.yml) — light paper #FBFAF7 + dark #17140F, brass ring/primary; verified
- [ ] Demo video + pitch deck (submission, 4 Jan)

## Definition of done (uniform)
1. Real (not mocked) where the card says so · 2. typecheck/lint/tests green · 3. committed as Daedalus
· 4. one brain line · 5. high-stakes only → decision log.

## Sprint 8 — Multi-organization tenancy (beta readiness)
- [x] Brain per-org tenant: `x-tamam-org` + `x-tamam-key` (BRAIN_TENANT_KEYS), 401 on bad key, tenant-safe get/promote
- [x] Org-level brain MCP registration (`createForOrganization`, tenant headers) + drawer via `POST /api/tamam/brain` proxy
- [x] Infisical wired: `SECRET_STORE=infisical` → estate keyvault, folder `/tamam` (verified: vault.put → `rakazo_…` in Infisical)
- [x] Provisioning runbook for an org (key → env → org MCP server) — docs/multi-org.md
- [ ] Auditor: sample only the org's approvals; findings → that org's brain tenant
- [ ] Knowledge bundle localStorage key scoped by org
- [ ] Per-org Infisical project (`tamam-<org>` + own identity) + Rakazo picks the project per org
- [ ] Per-org cop policy (policy nodes in the org's brain: blocked tools, thresholds)
- [ ] Per-org quotas / rate limits (per brain key + cop key counters)
- [ ] Per-org data rights: export/delete (brain: delete by tenant_id)
- [x] One-step org onboarding: provision_orgs.py cron (2 min) + brain admin ensure on demand — verified with a fresh signup (new org → brain+cop org servers → drawer note → bot cop_review allow)

## Sprint 9 — Beta ops (first external testers)
- [x] Email sending wired: Resend — domain tamamagents.ai verified (DKIM/SPF/CNAME in Cloudflare); EMAIL_PROVIDER=resend, EMAIL_API_KEY (RESEND_FER_G), EMAIL_FROM "Tamam <hello@tamamagents.ai>"; forgot-password flow verified (Resend sent "Reset your Tamam password"; bounce only for a non-existent test mailbox)
- [ ] Restrict signups (SIGNUP_ALLOWLIST) after the first beta wave
- [ ] Collect Fernando/kinakuta feedback + screenshots for the contest deck
