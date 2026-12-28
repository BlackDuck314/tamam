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
- S1-06 cop escalation modal (S3-02, UI) + JIT credential grant (M · ~EPIC-COP · daedalus)
- (moved to Done)

## Column: Done
- UI: pivot to conventional assistant-ui workspace — rail (team/space/Tams + needs-you) + header + Thread, Ledger skin, spatial field removed (verified in Chromium: geometry + reply + 0 errors) (done · this commit)
- UI: assistant-ui 0.16 Thread adopted in the shell — streaming thread + composer via a ChatModelAdapter over /send (NDJSON, turn-by-turn), shadcn ui components, Ledger token bridge; deployed live at app.tamamagents.ai (verified in Chromium: reply + action bar, no console errors) (done · this commit)
- fix(api): /send closes on the App Server turn_finished event (~1.4s replies instead of 60s) (done · 37e8586)
- Deploy: cell LIVE on Kiruna + public domain `https://app.tamamagents.ai` (Cloudflare tunnel `tamam`; tamam-shell nginx serves apps/shell/dist + proxies /send|/tams to tamam-api; verified: healthz tams=[cos,ld], injection 403, clean prompt streams) (done · 9401f52, 2026-12-24)
- Deploy: FULL CELL proven end-to-end (postgres+brain+letta+api boots; cop blocks injection 403; CoS streams "cell live") (done · ce8996b)
- Shell→cell wiring: Sheet.onSend → tamam-api via Vite /send proxy; REAL Tam answers in browser; cop 403s injection through the same path (done · this commit)
- S1-01 skin system + Ledger default (done · 5f6088f/6d5c08c)
- S1-03/04 AppServerTam live runtime (done · a8f7ba3)
- S1-06a cop local DLP (done · b4c5e61)
- S1-06b cop Jev inline judge + broker decision layer · DONE live (1598978)
- Deploy: tamam-api device (browser-safe seam, cop in front) (done · b3048cc)
- Deploy: letta first-boot init (Tams in-cell + shared token) (done · 182b120)
- S2-01 document editor model (done · d92d474)
- S2-05 recipe engine (done · 8b4b738)
- S5 adapters (done · 831f93c)
- epics.md + backlog-v1.md (done)
- EPIC-BRAIN build (C) thin own engine (done · f12f7f7)
- EPIC-BRAIN kernel wiring into the cell (done · b73c0df)
- Color UX (S1) — Tam identity hues + urgent/sealed (done · 17b8b4b)
- EPIC-DEPLOY letta leg — pinned image builds, own backend, own agents Tam-CoS/Tam-LD, auth App Server, DeepSeek, streams "cell-ready" (done · 4d513ab/bd4c040)

## Definition of done (uniform)
1. Real (not mocked) where the card says so; 2. typecheck + tests green; 3. committed as Daedalus;
4. one brain line; 5. high-stakes only → decision log.
