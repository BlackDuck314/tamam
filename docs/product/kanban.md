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

## Sprint 3 — Knowledge Navigator drawer
- [ ] Right drawer UI (browse `Mine / Organization`, search, filter by kind/tag/bundle)
- [ ] Select → build/save a bundle
- [ ] Admit inputs (file/link/image/audio→Whisper transcript/note)

## Sprint 4 — Context injection
- [ ] Bundle → scope chips (`focus · bundle · brain`) above the composer
- [ ] Grounding + citations back to source items

## Sprint 5 — Cop (SOA monitor)
- [ ] Tool Annotation (parse/map → primitive actions + resource labels)
- [ ] Tier 1 deterministic rules (allowlists / protected paths / secrets) — from `packages/cop`
- [ ] Tier 2 environment checks (URL / package / file verifiers)
- [ ] Tier 3 Jev judge (targeted, read-only); strictest-wins verdict; enforcement

## Sprint 6 — Vault + Auditor
- [ ] Vault: Infisical JIT grants (approve → scoped+TLL secret → auto-expire + audit)
- [ ] Auditor: weighted-random re-review + hash-chained receipt

## Sprint 7 — Ledger skin + demo/deck
- [ ] Ledger skin (tokens, wordmark, Tam avatars) over the default Rakazo theme
- [ ] Demo video + pitch deck (submission, 4 Jan)

## Definition of done (uniform)
1. Real (not mocked) where the card says so · 2. typecheck/lint/tests green · 3. committed as Daedalus
· 4. one brain line · 5. high-stakes only → decision log.
