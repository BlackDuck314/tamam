# Tamam — decision log

Newest first. **[D]** = Dante decided. **[P]** = proposed, waiting for Dante. **[TEAM]** = engineering call.

## 2026-11-27 (Dubai): research desk (E7 thin), engineering calls

Made while building branch `s2-research-desk`. Details and proof: `docs/architecture/s2-research-desk-report.md`.

| # | Decision | Status |
|---|---|---|
| T-E7-1 | **Two services, so the trifecta holds.** The Research worker (`services/research-worker`) has web access only: it gets prompt text (with addresses removed) and returns source cards. It has no private data and no actions, and dependency-cruiser rule `research-worker-no-private-data-or-actions` enforces this. The research desk (`services/research-desk`) holds the desk state and the internal files, and has no web access. | [TEAM] |
| T-E7-2 | Prompt suggestions and bucket notes use the gateway's existing **`research`** role. It is a worker role, so the gateway strips tools. No new `drafter` role was added. | [TEAM] |
| T-E7-3 | **The citation check is deterministic.** A sentence counts as cited only when its quote meets three tests: it is from a pinned, in-scope source; it appears verbatim in the stored source text, with offsets kept; and it shares at least 2 content words with the sentence. Every other factual sentence is marked "uncited". Questions and headings are not checked. This is a lexical proxy, not entailment. Measuring model quality against it is PENDING-REAL. | [TEAM] |
| T-E7-4 | Flagged sources stay visible and can still be pinned. A citation to a flagged source keeps its flags and is shown only as a quote. Nothing in a source can trigger anything. | [TEAM] |
| T-E7-5 | "Add file" (E7-S4) reads only text files (`.md`, `.txt`, at most 256 KB), only through the Totul READ port, from a picker of configured Totul Files shortcuts. PDF and Office files are out of scope for the thin desk. | [TEAM] |
| T-E7-6 | Live search and fetch adapters exist for Firecrawl, Perplexity (search results only) and plain HTTP (query string stripped). They have been tested only against local fake servers. Turning them on needs Dante's spend OK plus vault references. Until then, a deployment without web ports returns an explicit "no results". | [P] Dante: spend OK |

## 2026-11-27 ~00:45 (Dubai): first flow chosen

| # | Decision | Status |
|---|---|---|
| D-009 | **First flow = the new-joiner training course, end to end.** One loop owner (the training expert) gets a request and delivers a course on a new topic that needs research. The flow covers research, collaboration (review with the boss: deck, email, meeting), design, build, deploy (publish), and automation (every new joiner is enrolled in week 1, reminded in week 3, the owner is notified when someone completes, and a monthly engagement report goes out). This is Dante's canonical scenario from the vision. It replaces Daedalus's proposed "found → fixed → proven" flow, which becomes a candidate later lap. | [D] |
| D-010 | Totul Digital tenant access (tenant, API, spec) is being prepared by Valentin; expected ready 28 Nov. | [D] in progress |
| D-011 | Daedalus may SSH into Dante's laptop and work overnight. That includes the browser sessions for reverse-engineering NotebookLM and Fabric. Overnight work: storyboard → epics and requirements → UI/UX → wireframes → solution architecture. | [D] |
| D-013 | Runtime recommendation: **Letta for the resident Tams, grok-build as a sandboxed build-step worker**, behind a thin `TamRuntime` adapter (keeps Tams harness-agnostic). Neither runtime holds credentials; consequential tools are only `propose_action` into the approval/actor service. Evidence and scores: `docs/architecture/adr-runtime.md` (Letta 36/45, grok-build 32/45). Watch-out: Letta's Python/Postgres server is archived and the live line is letta-code (TS); its self-host server mode is experimental. | [P] Dante decides |
| D-012 | Course topic: default is Dante's example, "AI skills and secure agent design principles for new joiners". [P] Dante may swap in another topic that needs fresh research. | [P] |

## 2026-11-27 (Dubai): pivot away from the M365 shared-folder flow

Decided by Dante in the Daedalus CLI, conversation `tamam_build`.

| # | Decision | Status |
|---|---|---|
| D-001 | Seed v1's first flow (M365 shared-folder access request) is too narrow. Rethink the first flow so it is useful end to end. | [D] |
| D-002 | **No Microsoft Teams and no Microsoft 365.** The managed surface is a **Totul Digital** tenant (totuldigital.com: the team's own integrated platform covering cloud office, cloud/VPS, SOC/security and compliance, and network). Tamam takes over one tenant as an organisation and runs it: users, VMs, security monitoring, etc. | [D] |
| D-003 | Agent runtime: **grok-build** (xai-org, Apache-2.0) or **Letta**. Not decided yet. | [D] open |
| D-004 | Models: the usual open-weight families (DeepSeek, Kimi and similar). | [D] |
| D-005 | Tam avatars: the five mascots Dante sent on Telegram (Khatam, Thinker, Girih, Tamam!, Rosette) are the base. Optimise them as Rive animations. Source: `brand/avatars/`. | [D] |
| D-006 | Code lives at `gitlab.nmais1.pt/GreyDuck314/tamam` (private). | [D] |
| D-007 | Deploy on an estate server and publish through Cloudflare Tunnel. Prefer all-Cloudflare serverless if it fits the free tier. | [D] |
| D-008 | Reverse-engineer NotebookLM and Fabric (fabric.so), using Dante's accounts, Playwright and the REA skill, and reuse what we learn for the workspace modes. Grok Bot may be reverse-engineered too if useful. | [D] |

### Consequences for seed v1 and PRD v0.9
- PRD v0.9 (`prd/tamam-build-prd-v0.9.md`) is **superseded in part**. What carries over unchanged is the safety architecture: Reader without tools, deterministic policy, one-tap approval, least-privilege Actor without an LLM, Verifier, hash-chained audit, reconciler, kill switch, the generative-UI invariant, the originality rule, and the evidence rules. What changes is the flow, the channels (no Teams), the target platform (Totul Digital instead of M365/Graph), hosting (estate plus Cloudflare instead of Azure) and the runtime ADR.
- With Teams gone, the **Tamam workspace becomes the primary surface** for requesters and approvers, with email kept for notifications and approvals. This removes the conflict between seed v1 ("nobody learns a new portal") and the morphing-workspace vision.
