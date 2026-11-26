# ADR: Agent runtime for Tams

Status: **[P] proposed, Dante decides** (closes D-003 once decided)
Date: 2026-11-27. Author: Daedalus engineering subagent.
Evidence: shallow clones read in `/tmp/rt-eval` (since deleted). grok-build at the 2026-09-29 sync, letta-ai/letta at 2026-10-18, letta-ai/letta-code at 2026-11-26. Local `letta` CLI 0.34.71.

## 1. Context
- Every user has a **resident Tam**. It lives in the Tamam workspace (web UI), keeps memory across days, suggests next steps, spins up modes, researches, drafts decks and emails, builds and deploys the course site, and designs automations (vision §"canonical scenario", D-009).
- Tams are **harness-agnostic consumers of one organisational brain** over MCP and REST. Memory that matters belongs in the brain. Runtime memory is only a per-user working cache.
- Safety architecture from PRD v0.9 carries over: Reader without tools, deterministic policy, one-tap approval, an **Actor without an LLM**, Verifier, hash-chained audit. **The model can only request consequential actions. It never performs them.**
- Models: DeepSeek, Kimi or similar open weights, possibly self-hosted (D-004). Hosting: an estate server plus Cloudflare (D-007). Brief says 8 cores and 15 GB. Note: the box this ran on has 4 cores and 11 GB.
- Originality rule: this is a Championship entry, so the runtime must be a component. The product (brain, workspace modes, approval/actor, generative UI) must be ours.

## 2. Options
- **A. grok-build** (xai-org, Apache-2.0, Rust). A terminal coding agent with a TUI, headless `-p`, and **ACP agent server** mode (`grok agent stdio|serve`).
- **B. Letta**. Important finding: **the Letta V1 Python/Postgres API server is retired.** The `letta-ai/letta` README says the current source is `letta-ai/letta-code`, and V1 is on the `archive` branch. "Letta" therefore means **letta-code** (TypeScript/Bun, Apache-2.0). It provides stateful agents, git-backed memory, an App Server, a headless mode and an Agent SDK. Its default backend is Letta Cloud. A local/self-hosted backend exists but is flagged experimental.
- **C. Third option.** None clearly beats both, so none is added. Building our own loop on the OpenAI Agents SDK is the fallback (see §7).

## 3. Evidence and scores (1–5)

| Criterion | A grok-build | B Letta (letta-code) | Evidence |
|---|---|---|---|
| Resident persistent agent with memory per user | **2**. Persistent sessions on disk (`~/.grok/sessions/`, resumable by ID). Cross-session memory is "experimental and disabled by default". It is scoped per repo/global as Markdown topics plus `/dream` consolidation. The model is coding sessions, not a persona agent per user. | **5**. Core design: a long-lived agent identity, conversations, memory blocks/MemFS (git-backed Markdown), sleep-time/reflection memory workers, and `letta agents`/`letta memory` CLIs. This estate already runs 9 resident agents on it. | grok: `crates/codegen/xai-grok-pager/docs/user-guide/13-memory.md`, `17-sessions.md`, `crates/codegen/xai-grok-memory/src/dream.rs`. Letta: `letta --help` (memory, agents, messages), `src/headless-memory-worker.test.ts`, https://docs.letta.com |
| Server/API embedding in a web UI with streaming | **3**. `grok agent serve --bind … --secret` gives a WebSocket ACP (JSON-RPC) with streamed replies, tool-call updates, thought streams and permission prompts. Headless `--output-format streaming-json` emits NDJSON. ACP is IDE-shaped, so we would need a bridge to the browser. | **4**. `letta server --listen` runs an App Server over WebSocket with capability-token/JWT auth. `--openai-api` exposes each agent as a model on `/v1/chat/completions` and `/v1/responses` (streaming). There is also a TS Agent SDK and channels. Deduction: tied to the letta-code runtime and its fast-moving protocol. | grok: `user-guide/15-agent-mode.md`, `14-headless-mode.md`, `crates/codegen/xai-acp-lib`. Letta: `letta server --help`, `src/cli/subcommands/listen-app-server.ts`, `src/app-server-client.ts`, https://docs.letta.com/letta-agent-sdk/overview |
| Multi-agent (Tam spawns workers) | **4**. `spawn_subagent`, personas, parallel child sessions with their own context, `get_command_or_subagent_output`/`kill_…`, plus Rhai background workflows (`/deep-research`). | **4**. Task/subagent tool with a subagent tool policy, remote "computers", cross-agent messaging, and an Agent tool that can even launch external harnesses (Claude Code, Codex). We are using these right now. | grok: `user-guide/16-subagents.md`, `crates/codegen/xai-grok-subagent-resolution`, `crates/codegen/xai-workflow`. Letta: `src/tools/subagent-tool-policy.ts`, `letta computers`, this subagent run itself |
| Tool/MCP and enforcing "model only requests" | **4**. MCP client (`xai-grok-mcp`). allow/ask/deny rules, `dontAsk` strict allowlist mode, `PreToolUse` hooks that still apply under always-approve, an OS sandbox and an egress proxy. Built-ins can be disabled per toolset. | **4**. MCP client with OAuth, `letta mcp`, client-side tool contract, hooks (`PreToolUse`), permission modes (`src/cli/subcommands/permissions.ts`, `src/headless-permission.ts`), and toolset `none` plus custom tools via mods. | grok: `user-guide/22-permissions-and-safety.md`, `10-hooks.md`, `crates/codegen/xai-grok-hooks/src/discovery.rs`, `crates/codegen/xai-grok-sandbox`. Letta: `src/mcp-client.ts`, `src/hooks/executor.ts`, `src/tools/README.md`, `letta --toolset` |
| Model-provider flexibility | **5**. Any `[model.<name>]` with `base_url`, `api_backend = chat_completions/responses/messages`, `context_window`, extra headers and query params. This covers DeepSeek, Kimi/Moonshot, vLLM and SGLang directly. Default is grok-4.5, so we would override it. | **5**. BYOK providers include `openai-compatible` (custom base URL), `moonshot`, `kimi-code` and DeepSeek, among others, plus local-provider mods. The estate already runs a self-hosted Qwen ("sovereign" provider) through it. | grok: `user-guide/11-custom-models.md`. Letta: `src/providers/byok-providers.ts` (L143 openai-compatible, L186 moonshot, L193 kimi-code, L234 deepseek), `src/skills/builtin/creating-mods/references/providers.md` |
| Code-building (build/preview/publish) | **5**. A first-class coding agent: file edit/patch, terminal, background tasks, checkpoints/rewind, worktrees, a codebase graph, plan mode and a sandbox. The tools port codex and opencode implementations. | **4**. A capable coding harness (Bash, edit, patch, background tasks, LSP, skills). It is the same class of tool, but its focus is the stateful agent rather than the coding loop. | grok: `crates/codegen/xai-grok-tools`, `xai-grok-workspace`, `xai-fast-worktree`, `xai-codebase-graph`, `THIRD-PARTY-NOTICES`. Letta: `src/tools/manager.ts`, `src/lsp` |
| Operability on our host | **3**. A single static Rust binary with no DB, so the footprint is small. But building from source needs Rust, DotSlash and protoc. The official binary comes from `x.ai/cli/install.sh`, which wants a browser login on first launch (API key/custom model avoids it). Telemetry (Mixpanel/OTel) can be disabled with `telemetry = false`. Not smoke-tested because the host has no cargo and I avoided the curl-bash installer. | **3**. Node 22 plus an official `docker/Dockerfile`. Already installed and running on this estate (0.34.71). **No Postgres any more.** The local backend is file-based (`src/backend/local/*`) and gated by `LETTA_LOCAL_BACKEND_EXPERIMENTAL`. The non-experimental path is Letta Cloud, which goes against "self-hosted". Each agent process is around a few hundred MB, so fine for tens of users. | grok: README "Building from source", `user-guide/05-configuration.md` L93, `crates/codegen/xai-mixpanel`. Letta: `src/backend/local/paths.ts`, `docker/Dockerfile`, letta-ai/letta README "Historical source" |
| Licence and originality fit | **4**. Apache-2.0 with notices for codex/opencode ports. It is clearly a component. The xAI branding should not appear in our UI. | **4**. Apache-2.0. It is clearly a component. Risk: judges may see "a Letta agent with a skin" unless the brain, workspace and actor service are visibly ours. | `LICENSE` in both repos; grok `THIRD-PARTY-NOTICES` |
| Maturity and risk | **2**. A one-way monorepo sync ("Synced from monorepo", `SOURCE_REV`) that does not accept external contributions. Designed around xAI models and auth. Memory is experimental. ACP is young. We cannot influence the roadmap. | **3**. Actively developed (commit on 2026-11-26) and battle-tested on this estate. But the V1 server we might have assumed is archived, the self-host backend is experimental, and the release churn is high (0.34.7x). | grok: `CONTRIBUTING.md`, README note; Letta: git log, letta README |
| **Total (/45)** | **32** | **36** | |

## 4. Decision (recommendation) [P]
**A split, with Letta as the resident Tam and grok-build as the build-mode worker, both behind our own seams.**

1. **Resident Tam = a letta-code agent per user** running on our own App Server (`letta server --listen` with JWT auth) and the local backend. There is one agent per user, and each workspace mode is a conversation. Letta memory holds only the persona, user preferences and working state. Organisational facts are read from and written to **the brain over MCP**.
2. **Build worker = grok-build in ACP mode** (`grok agent serve`, or stdio per job) inside a sandboxed container per build job. It points at DeepSeek or Kimi through `[model.*] base_url` and has a strict tool allowlist. A Tam requests a build through a `request_build` tool. The orchestrator starts grok-build on a scratch repo and streams ACP events to the "build" mode pane. The output is a preview URL, never a deploy.
3. **The model can only request actions.** Neither runtime gets credentials for Totul Digital, email, Cloudflare or GitLab. The only consequential tools are `propose_action(...)` MCP tools, which write a typed request to the **approval/actor service** (deterministic policy → one-tap approval → LLM-free Actor → Verifier → hash-chained audit). Defence in depth: `PreToolUse` hooks plus deny rules in both runtimes, and egress allowlisting.
4. **Thin runtime adapter.** The workspace talks to `TamRuntime` (send/stream/interrupt/spawn) in our backend, never directly to Letta or ACP. Swapping runtimes is then a single adapter, which protects us from Letta churn and keeps us harness-agnostic, as the vision requires.

Fallback if Dante wants one runtime only: **Letta alone** (36/45). Its own coding tools are good enough for a course site.

```
Browser workspace ──WS──▶ Tamam backend (TamRuntime adapter, auth, UI events)
                            ├─▶ letta-code App Server: Tam/user (memory, chat, modes)
                            │      └─ MCP ─▶ Brain (MCP+REST)  ◀─ MCP ─┐
                            ├─▶ grok-build ACP (build jobs, sandbox) ───┘
                            └─▶ Approval/Actor service ◀── propose_action (only path to side effects)
                                   └─ Actor (no LLM) ─▶ Totul Digital / email / CF deploy ─▶ Verifier ─▶ audit
```

## 5. Consequences
- **+** Persistent per-user Tams arrive on day one, using operational knowledge the estate already has.
- **+** A best-in-class coding loop for the build step, and both runtimes are swappable behind the adapter.
- **+** One provider config pattern (OpenAI-compatible `base_url`) covers DeepSeek and Kimi in both.
- **−** Two runtimes (Node and Rust) to operate, version-pin and sandbox.
- **−** Letta's self-host local backend is experimental. We must pin a version and back up its storage dir (and MemFS git).
- **−** grok-build is a read-only upstream. We pin a binary/commit and never patch it.
- **−** We need a backend bridge from ACP to the browser stream.

## 6. Open questions
1. [P] Dante: split (recommended) or Letta-only?
2. Is Letta Cloud acceptable for the demo, or is a strictly self-hosted local backend required? (This drives the risk score.)
3. Which models and endpoints? Hosted DeepSeek/Kimi APIs, or self-hosted vLLM? (CPU-only 8c/15 GB cannot serve these models.)
4. Can the grok-build release binary run with only a custom model and no x.ai login? Smoke-test this on a disposable VM.
5. How do Letta memory blocks and the brain divide up? Proposed rule: "runtime memory = per-user cache; brain = source of truth". This needs a brain ADR.
6. Concurrency: how many resident Tam processes fit on the host? Measure RSS per agent.

## 7. Not chosen
- A custom loop on the OpenAI Agents SDK or LangGraph gives maximum originality and control but no resident memory or coding tools out of the box. It is the fallback if both runtimes prove unworkable. It does not clearly beat either option, so it stays off the shortlist.
