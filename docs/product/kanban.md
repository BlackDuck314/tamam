# Tamam — kanban board (GitLab-mapped)

The board's columns = the sprints. Each card is one line with its labels; the Epic dimension is in
docs/product/epics.md. When `gitlab.nmais1.pt` is reachable, these become GitLab issues with the
same labels (`~EPIC-*, ~size:S|M|L, ~owner:daedalus|heph|dante, ~sprint:S1..S5`).

## Column: Backlog (ready to pull, not yet in a sprint)
- S2-02 Table editor model (M · ~EPIC-ENGINE · heph)
- S2-03 Chart editor model (M · ~EPIC-ENGINE · heph)
- S2-04 Flow editor model (M · ~EPIC-ENGINE · heph)
- S3-01 Delayed weighted-random re-review (M · ~EPIC-COP · daedalus)
- S4-01 CoS briefings morning+evening (M · ~EPIC-TEAM · daedalus)
- S4-02 Autonomy + notification policy + kill switch (M · ~EPIC-TEAM · daedalus)
- avatar rig + Rive (L · ~EPIC-SURFACE · daedalus/Dante)

## Column: In progress (this sprint)
- S1-06 cop escalation modal (S3-02) (M · ~EPIC-COP · daedalus)
- (moved to Done)
- Color UX: wire urgent/sealed + Tam identity colors (S · ~EPIC-SURFACE · daedalus) — DONE, see below
- EPIC-BRAIN build (C): copy 201-migration schema, thin own engine · DONE — generic kernel + live pg proof (f12f7f7)
  - EPIC-BRAIN kernel wiring into the cell (tamam-brain container runs the store + recall) · DONE — live via compose (b73c0df)

## Column: Done
- S1-01 skin system + Ledger default (done · 5f6088f/6d5c08c)
- S1-03/04 AppServerTam live runtime (done · a8f7ba3)
- S1-06a cop local DLP (done · b4c5e61)
- S2-01 document editor model (done · d92d474)
- S2-05 recipe engine (done · 8b4b738)
- S5 adapters (done · 831f93c)
- epics.md + backlog-v1.md (done)
- Color UX (S1) — Tam identity hues + urgent/sealed (done · 17b8b4b)
- EPIC-DEPLOY letta leg — pinned image builds, own backend, own agents Tam-CoS/Tam-LD, auth App Server, DeepSeek, streams "cell-ready" (done · 4d513ab/bd4c040)

## Definition of done (uniform)
1. Real (not mocked) where the card says so; 2. typecheck + tests green; 3. committed as Daedalus;
4. one brain line; 5. high-stakes only → decision log.
