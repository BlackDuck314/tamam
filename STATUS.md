# Tamam: status

_Updated 1 Dec 2026 (UTC), by Daedalus._

## The pivot (locked 27 Nov, recorded in `DECISIONS.md`)
Tamam is no longer the thread-centric "cockpit + audit" product from Sprint 1. Dante re-aimed it at a **team-of-Tams + attention layer**:

- **Core principle: human attention is the scarce resource.** The objective is verified value per unit of his attention — shift the burden from the human to the AI.
- **Workspace = where work happens; Tams = teammates.** One **chief-of-staff Tam (CoS)** is always present and undeletable; specialist Tams are optional, each owning a space / process / topic / watch.
- **The notch is the attention anchor** (ambient → notify → interrupt → minimized). Interruptions are decision-only and CoS-only, each with a rule, sender and deadline, and a one-tap "worth it / not worth it".
- **Runtime: Letta only.** Tams are Letta agents; the estate brain is their long-term memory. No grok-build (a coding harness only). See `docs/architecture/adr-runtime.md`.
- **UI stack: assistant-ui (thread/tool state) + OpenUI/Thesys (generative layer) + shadcn/ui (tokens) + Rive (Tam avatars) + Motion.** See `docs/ui-stack-decision.md`.
- **Shell built from scratch** around the v3 team/notch model — not extended from the old `apps/web`.

## Where the build stands
- **`apps/shell`** — the fresh v3 shell: team notch, CoS, briefings, interruption card, object desktop. Builds clean; an early scaffold, not yet wired to the runtime or brain.
- **`apps/web`** — the Sprint 1 engine (threads, modes, generative registry, model gateway, audit, injection gate; 593 unit + 29 E2E at last run) is retained as a **substrate/reuse pool**, not the product shell.
- Wireframes v1→v3 and reverse-engineering notes (NotebookLM, Fabric, Grok Bot desktop) are in `brand/mockups/` and `research/`.
- **ADR-124** (native per-Tam secrets vault, `kv/tams/{tam_id}/` + per-Tam AppRole, injected as `$NAME` refs) is drafted in `docs/architecture/adr-index.md`.

## Open with Dante (unchanged)
1. **Models & spend:** Chinese APIs for dev, open weights on sovereign hardware for the demo — and OK to spend a few $ on live smoke tests?
2. **Hosting:** Cloudflare Pages + Letta backend on an estate server via Tunnel (judge sandbox must stay up to May 2027).
3. **Search provider** (Firecrawl vs Perplexity) and **alert channel** (ADR-120).
4. **Totul tenant + API spec (Valentin)** — still the critical path to any real run.

## Next
Prompt & Action Broker (in the foundation, shadow mode first), then wire `apps/shell` to the TamRuntime (Letta agents + brain memory), then real runs once the Totul tenant lands.
