# Tamam deployment cell

Self-contained runtime for the Tamam product, on Kiruna. **One Docker Compose project** with its own
private network, volumes, and nothing shared with the estate brain (`ai-staff`) or the engineer's
Letta.

## Services
| Service | Role | How it's built |
|---|---|---|
| `tamam-postgres` | brain store — fresh, scoped `continuous_claude` schema | `postgres:16` image + empty volume |
| `tamam-brain` | knowledge engine (recall / propose_fact / promotion) | OUR code + rehearsed migrations, own `ADMIN_URL` |
| `tamam-letta` | Letta App Server + agents (CoS + specialists), model → DeepSeek | `node:22` + pinned `@letta-ai/letta-code@0.34.98` |
| `tamam-api` | the runtime device: `AppServerTam` seam + the cop | our `services/tam-runtime` code |

## Why containers
Isolation (own network/volumes/ports), reproducibility (`up`/`down -v`), and movability — the same
file deploys to a dedicated box later unchanged.

## Build order (and why)
1. **`tamam-letta` first** — lowest risk, and the shell needs it first. `node:22` + pinned letta-code
   (`0.34.98`, the version proven live 2026-12-11, commit a8f7ba3); entrypoint `letta server --listen`.
2. **`tamam-postgres` + fresh schema** — the rehearsed migration chain into an EMPTY `continuous_claude`.
3. **`tamam-brain`** — containerize the engine with its own `ADMIN_URL` pointing at the fresh store.
4. **`tamam-api`** — AppServerTam seam (shell endpoint) + cop (DLP/broker/auditor) in front.

## Prove before deploy
Build + prove the whole cell on **social02** first (pure build/verify), then `docker compose up -d`
on **Kiruna** verbatim. Never experiment on Kiruna.

## Secrets
`DEEPSEEK_API_KEY` and `TAMAM_DB_PASSWORD` are injected via env / the cell's vault at run time,
never committed. `.env.example` is the only env file tracked.

## Status
- [ ] letta.Dockerfile + build (pinned 0.34.98)
- [ ] brain.Dockerfile + migration-into-empty-DB (the fiddly part)
- [ ] api.Dockerfile (AppServerTam + cop)
- [ ] prove cell on social02
- [ ] deploy to Kiruna

## Provider note (confirmed)
DeepSeek is env-configured: the bundle maps `deepseek` → `DEEPSEEK_API_KEY` (letta.js). No `connect`
flow needed — just set `DEEPSEEK_API_KEY` in the cell (compose `.env`). Proven live: a cell turn
streamed `"cell-ready"` with the key set.

## Integration boot sequence (next, full cell locally)
1. `tamam-lette` init: on first boot, create Tam-CoS + Tam-LD in the cell's own backend and write
   `cos=…`/`ld=…` + `ws-token` to the shared `tamam-ws-token` volume (deploy/letta-init.sh).
2. `tamam-api` env: `TAMAM_WS_TOKEN` (from the same volume), `TAMAM_COS_AGENT`/`TAMAM_LD_AGENT`
   (parsed from the init file), `TYPESAFE_AIS` (vault-injected; local proof = estate mirror).
3. `docker compose up` → postgres + brain (migrations) + letta (agents + authed App Server) + api.
4. Prove: `curl -X POST localhost:8284/send` with an injection string → 403 (cop); with a clean
   prompt → the CoS streams a reply. Then wire apps/shell Sheet.onSend → tamam-api /send.
Status: cop (1598978) + api device (b3048cc) + letta init built; full-cell integration boot is the
single remaining wiring step before the shell→cell proof and Kiruna.
