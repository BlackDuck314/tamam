# Tamam morph plan — Rakazo → Tamam (harness + the moat + the Knowledge Navigator)

Status: PLAN for Dante (2026-12-28). Author: Daedalus. Builds on rakazo-adoption-plan.md.

## The frame (one line)
Rakazo is the **harness** (workspace, bots, chat, spaces, connectors, routines, computers,
approvals, audit, web/desktop/mobile). The **moat** is ours — brain, cop, vault, auditor — plus the
one new surface that makes the moat visible and usable: the **Knowledge Navigator** (right drawer).

## What changes on the workspace (the moat, concretely)

- **Brain** — replaces Rakazo's markdown "memory notes" with **typed, trust-ranked, provenance-chained
  knowledge**. Every "context item" is a brain *node* (kind + title + summary + tier) plus a
  *pointer* (`{schema, ref}`) to where the data actually lives. The brain is the **index**, never the
  store. Recall is grounded and **cited** back to the source item. Trust tiers: proposed (agent) →
  human-confirmed → promoted; quarantined facts never surface to a bot.
- **Vault** — **no standing credentials**. Approve → Infisical issues a scoped + time-to-live secret
  → act → auto-expire + audit. Rakazo already has a native `SECRET_STORE=infisical` path; the cop's
  `approve` becomes the JIT trigger. A Tam never holds a long-lived secret.
- **Cop** — every consequential action passes the **broker**: local DLP → Jev judge →
  `ALLOW / TRANSFORM / CONFIRM / APPROVE / DENY`. **Fail-closed** on dangerous classes; **no human
  override of a categorically-forbidden action** (the lever is changing policy, itself a logged act).
  Rakazo's approval cards + its built-in Jev auto-review are the surface; our broker is the decision
  layer behind it.
- **Auditor** — **weighted-random re-review** of past intakes in hindsight (airport-style), on a
  risk-weighted (not uniform) schedule; independent of the CoS; reports to Dante alone. Catches
  threshold-gaming and "looked fine at intake". Hash-chained spine ties every claim/action to its
  audit receipt.

## The Knowledge Navigator (right drawer) — the design

Dante's ask, in one line: *"a knowledge navigator pane — show/search/browse every object I can
leverage in any chat, and admit NotebookLM-style inputs (files, links, images, audio, notes)."*

This is the **bundle** concept from the original design, made tangible, NotebookLM's "Sources" pane
generalized to *any object*.

### A "context item" = a brain node + a pointer
| Field | Meaning |
|---|---|
| `kind` | `design-system · stencil · controlled-doc · policy · database · data-view · note · file · link · image · audio · flow · deck · decision` |
| `pointer` | where the real data lives: `{schema: "file"|"url"|"postgres"|"s3"|"connector"|"note", ref: …}` |
| `summary` | a one-line abstract + optional embedding for search |
| `provenance` | owner, source, tier (human-confirmed vs agent-guessed), last-used |

The brain is the **index**; the object's content stays where it's owned. Selecting an item into
context means the brain hands the bot the **pointer + summary** (and, for small items like a note
or a policy, the full text) — never a blind copy.

### The drawer's three jobs
1. **Browse + search** the library — sections **Mine / Organization**; filter by kind, bundle, tag,
   recency; search over title + summary + embeddings (the brain already has recall).
2. **Build a bundle** — select items → they become the **active context** for this session (and, when
   saved, reusable: "Save as bundle: Q4 onboarding"). The bundle is the **scoping boundary** the
   bots start from.
3. **Admit inputs** — drag/drop / paste / upload into the drawer:
   - file → stored, pointer + summary; link → pointer + fetched summary; image → pointer + vision
     summary; **audio → Groq Whisper transcript → a note node**; pasted text → a `note` node.
   Every admitted input becomes a searchable, reusable context item.

### How it reaches the chat — the "context gradient" (the real differentiator)
The drawer makes the brain's scoping **legible**, so the chat is grounded and honest about it:
- **Scope chips** above the composer: `focus: <item> · bundle: <name> · brain: reachable`.
- The active bundle is injected as **grounding context**; answers **cite** the source item (the
  audit line). A Tam can `brain recall` deeper into any item on demand — the gradient, not a silo.
- Because the bundle is per-space and shared, **any Tam** in the space reads the same context
  ("in any main chat and session from any tam").

### Why this beats a plain file-picker
Rakazo already has connectors/artifacts/shared-memory as separate tabs. The Navigator unifies them
into **"objects I can bring into context"**, with the brain under it — so a "design system" and a
"controlled document" and a "data view" are the *same kind of thing* (a typed pointer), searched and
cited the same way, instead of three different UIs.

## Phases
- **P0 (done):** Rakazo on Kiruna + DeepSeek + first bot + published at `app.tamamagents.ai`.
- **P1 — rename + team:** rename the first bot → **CoS** (the managing bot), create specialist Tams
  (L&D, Finance, …) + a group. (hours)
- **P2 — brain MCP (the foundation):** wrap the brain kernel as a private MCP server —
  `objects.list/search/get`, `bundle.create/add/remove/list`, `recall` — registered in Rakazo
  (`MCP_ALLOW_PRIVATE_ENDPOINT=true`). Prove a bot recalls a brain fact with provenance. (1 day)
- **P3 — the Knowledge Navigator drawer:** the right-drawer UI (browse/search/select/input-admit)
  over the brain MCP. (1–2 days)
- **P4 — context injection:** bundle → scope chips + grounding + citations in the chat. (1 day)
- **P5 — security moat:** cop as the approval gate, vault JIT via Infisical, auditor re-review.
- **P6 — Ledger skin + demo/deck.**

## Open decisions for Dante
- **D1 — item taxonomy:** confirm the `kind` list (design-system, stencil, controlled-doc, policy,
  database, data-view, note, file, link, image, audio, flow, deck, decision) — any to add/rename?
- **D2 — bundle scope:** per-user only, or org-shared with read/edit per item? (Recommend: both —
  "Mine" and "Organization", the latter governed by the cop.)
- **D3 — where object content lives:** files/audio/notes on the Kiruna cell's object store; links/db
  as pointers only. Confirm acceptable vs. pulling big files into context.
- **D4 — skin before or after the drawer:** I'd do the drawer first (functionality), Ledger last
  (you already set that sequence). Confirm.

## Rebrand + fork (2026-12-28)

**Do we fork? Yes.** A proper rebrand — the product name, the "Bot"→"Tam" naming convention,
icons, and docs across Rakazo's 17-language i18n catalogs — is a source-level change, not a skin.
Rakazo is **Apache-2.0**, which permits forking with attribution. So we fork and build our own images.

### Attribution (required, and we do it properly)
- **Retain** the Apache-2.0 `LICENSE` and the `NOTICE` (third-party notices: OpenMausBot
  Apache-2.0, Nous Research MIT — the Grok import code).
- **Add** a NOTICE entry / README banner: "Tamam is a fork of Rakazo
  (https://github.com/elie222/rakazo), © 2026 elie222 and Rakazo contributors, Apache-2.0. Modified
  by the Ferrini Estate to create Tamam: rebranded; added the brain/cop/vault MCP plug-ins and the
  Knowledge Navigator."
- Keep copyright headers in modified files and note significant changes (Apache-2.0 §4).

### The fork
- Fork `elie222/rakazo` → `tamam` on our GitHub (BlackDuck314; we have `GIT_PAT`).
- **Rebrand surface:** name "Rakazo"→"Tamam" (title, onboarding, settings, emails, desktop/mobile
  app names); terminology "Bot"→"Tam"; the wordmark/logo→a Tamam mark; Ledger tokens.
- **Build our own images** from `infra/compose` (the `app`, `computer`, `updater` Dockerfiles) and
  publish to our GHCR; repoint Kiruna's install from `ghcr.io/elie222/rakazo/*` to ours.

### Minimize divergence (fork maintenance is the real cost)
Rakazo pushes daily. We stay close to upstream: brain/cop/vault stay **external (MCP)**, not in the
fork; the Knowledge Navigator is a **self-contained addition** under `apps/web` (one drawer
component + a bundle data source) so it re-applies cleanly on upstream merges; rebrand is
string/token/asset changes, not logic. Upstream merges are a periodic chore we own.

### Naming decisions to confirm
- **D5 — "Bot" → "Tam"** everywhere in the UI (recommended — it *is* the identity) vs keep "Bot"
  internally and surface "Tam" only in key spots. Full "Tam" is a bounded string-pass (i18n catalogs
  are centralized), but full 17-language localization of "Tam" is a later pass; do English now.
- **D6 — product name** "Tamam" (domain stays `app.tamamagents.ai`).
- **D7 — fork repo + org** — `BlackDuck314/tamam` (we hold the token) vs a VDR org repo.
