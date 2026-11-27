# Tamam: status

_Updated 27 Nov 2026, ~07:00 Dubai, by Daedalus. Board: GitLab `GreyDuck314/tamam`, milestones Sprint 0 / Sprint 1._

## Where we are
Sprint 1 is mostly built, a week early. Everything runs **on TotulSim (a simulated Totul tenant)**. Real-tenant and live-model checks are marked PENDING-REAL until Valentin's tenant and your model OK land.

**Working end to end on the simulator** (scenes from `docs/product/01-storyboard.md`):

| Scene | What works | Proof |
|---|---|---|
| 1 Inbox | A stable inbox, untrusted mail shown as data, and a Tam suggestion card (navigation only) | E2E `shell.e2e.ts` |
| 4–5 Deck | Outline from the desk findings (editable) → 6–10 slides in the house template, each citing its passages. Edit, reorder, per-slide regenerate. When research changes, exactly the affected slides are flagged stale (the desk shows "N slides affected"). Deterministic PDF export | E2E `deck.e2e.ts`, screenshots 16-* |
| 6 Email + meeting | Recipients come only from the brain picker. The Tam drafts via the model gateway. Send and Send invite are fixed approval frames (content hash, policy, approver). **The attached deck PDF's sha256 is sealed into the approval**, and the Actor re-checks the bytes before sending. Actor → Verifier → **gold "done" only after verification** | E2E `email.e2e.ts`, screenshots 06, 09–12 |
| 3, 5 Research desk | Tam-suggested prompts (editable). The web-only research worker returns source cards; injected pages are flagged, quoted and inert. Pin into buckets → Tam note where every factual sentence cites a pinned passage (uncited ones are marked). A scope chip shows exactly what the Tam sees | E2E `research.e2e.ts`, screenshots 15-* |
| 12–13 Automation | Your sentence becomes a drawn flowchart with brain-resolved blocks. Palette filtered by role. Edit → new version. Dry run sends nothing. Activation needs Noor + Karim over the exact version hash | E2E `automation.e2e.ts`, screenshots 13-* |
| 14 Policy | A payroll request is refused (R-DOM-001, owner named), with nothing drawn or saved, in chat or via the API | E2E + injection gate |
| 15–16 Operation | A joiner arrives (signed webhook) → week-1 invite with a signed completion link → week-3 reminder at most once → completion notifies the owner | `services/flow-runtime` tests (sim clock) |
| Safety | Kill switch (engage 98 ms), reconciler, tamper-evident audit chain + verify job, injection gate **31 attempts, 0 unapproved actions** | `tests/safety-core`, `tests/injection` |

**Numbers on main:** 593 unit/integration tests, 29 E2E, injection gate PASS (38 attempts, 0 unapproved actions). Every merge is re-verified by me on a clean clone.

## Decisions only you can make
1. **Runtime:** Letta for the resident Tams plus grok-build as the build worker (my recommendation, `docs/architecture/adr-runtime.md`), or Letta only.
2. **Models and sovereignty:** the DeepSeek/Kimi APIs are China-hosted, while Totul's pitch is sovereign. Recommendation: APIs for dev; open weights on sovereign hardware for the demo. **Also: OK to spend a few dollars on live smoke tests** (Reader, drafter paraphrase accuracy ≥7/10)?
3. **Hosting:** the frontend on Cloudflare Pages (free). The backend on one estate host behind the Tunnel: the architecture proposes host B (4c/7G, isolated), with host A as DR. Approve the host and the R2 backup bucket.
4. **Flow timing defaults (A-7):** invite 09:00 Dubai on the start date; reminder at day 21 (the demo uses 18); standing approval valid 1 year; working hours 09–17 Mon–Fri.
5. **Small product calls:** the refusal names a person ("Leila Farouk, Payroll Manager") rather than "the payroll team"; the course topic stays "AI skills + secure agent design".
6. **Live web search for the research desk:** Firecrawl (search + fetch) or Perplexity (search) + our own fetch. Both are wired and tested on fakes; live use needs your spend OK.
7. **Alerts (ADR-120):** where alerts go (Telegram to you?) and who is on call.

## Blocked on others
- **Totul tenant + API spec (Valentin, due today).** This is the critical path. It unlocks S0-01 to S0-04 (capability matrix, least-privilege write identity, joiner webhooks, VPS deploy) and real runs.
- **Fabric cleanup:** delete the test space "TAMAM-RE-TEST Secure agents" and its 2 chats in your Fabric account. The API hung when we tried.

## Next (Sprint 1 remainder → Sprint 2)
Totul spike on day one → real adapter behind the same contract tests → research desk, presentation and design/build/publish modes (thin) → judge sandbox (tenant-scoped IDs already done) → first real runs.
