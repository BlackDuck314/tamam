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

## Status — DEPLOYED ON KIRUNA (2026-12-24)
- [x] letta.Dockerfile + build (pinned 0.34.98)
- [x] brain.Dockerfile + migration-into-empty-DB (the fiddly part)
- [x] api.Dockerfile (AppServerTam + cop)
- [x] prove cell on social02 (18–21 Dec)
- [x] deploy to Kiruna — `/opt/tamam`, `docker compose up -d --build`, 6 services up
- [x] domain — `https://app.tamamagents.ai` (Cloudflare zone `tamamagents.ai`, tunnel `tamam`
  id `738deca8-1510-4382-930c-0e07a46a3769`; ingress app + apex → `tamam-shell:8080`)
- [ ] escalation UI + JIT credential grant (S1-06, in progress)
- [ ] full flow: shell `Sheet.onSend` end-to-end through the public URL inside the browser

### Kiruna facts (verified 2026-12-24)
- Host `prime-dante` (100.96.253.17), stack at `/opt/tamam`, deploy env `/opt/tamam/deploy/.env`
  (TAMAM_DB_PASSWORD, DEEPSEEK_API_KEY, TYPESAFE_AIS, TAMAM_TUNNEL_TOKEN — mode 600, never in git).
- Verification: `/healthz` → `tams:["cos","ld"]`; injection via
  `https://app.tamamagents.ai/send` → **HTTP 403** (`hazards above action threshold: injection, policy`);
  clean prompt → CoS streams tokens (`app` + ` live`).
- Ports bound to `127.0.0.1` only (8283 letta, 8284 api); the Cloudflare tunnel reaches the services
  by compose name (`tamam-shell`, `tamam-api`).
- `tamam-shell` = nginx serving `apps/shell/dist` + proxying `/send|/tams` to `tamam-api:8284`.
- All services `restart: unless-stopped`.
- After editing `.env` you must recreate the affected container (`docker compose up -d --force-recreate
  <svc>`) — compose expands `${...}` at container-create time, so a token written to `.env` after the
  first `up` is NOT picked up on a plain restart.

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
