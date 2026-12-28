# Tamam — epics

Status: current. Author: Daedalus. The product is a fork of Rakazo (Apache-2.0) rebranded to Tamam;
the moat is ours: brain, cop (SOA), auditor, vault. Each epic has a goal + acceptance criteria.
Sprint assignment lives in [kanban.md](kanban.md); the security design basis is
[../security/soa-adoption.md](../security/soa-adoption.md).

## EPIC-0 — Foundation: fork + rebrand + deploy
Take ownership of the harness and make it "Tamam".
- Goal: `BlackDuck314/tamam` fork rebranded (name + "Bot"→"Tam" + logo), running on Kiruna at
  `app.tamamagents.ai` on DeepSeek, with attribution in place.
- Accept: opening the URL shows "Tamam" (not "Rakazo"); UI copy says "Tam"; fork attribution in
  README/NOTICE; legacy bespoke code preserved on `legacy-bespoke`.

## EPIC-1 — Brain (knowledge graph + TKG taint lineage)
The typed, trust-ranked, provenance-chained knowledge store — and the cop's Security State.
- Goal: brain kernel ported into the fork as a private MCP server (`objects.list/search/get`,
  `recall`, `bundle.*`, `promote`), with taint-lineage edges (resource → derived-from → labels).
- Accept: a bot recalls a brain fact with provenance; a tainted file's label propagates across turns;
  facts are tier-gated (proposed → human-confirmed → promoted), quarantined facts never surface.

## EPIC-2 — Cop (neuro-symbolic oversight agent)
The inline monitor at the tool-execution boundary, per the SOA paper.
- Goal: Tool Annotation → three-tier cascade (deterministic → environment → Jev) → strictest-wins
  verdict → enforcement, with the Security State (brain) read/updated every call.
- Accept: a `.env → summary.txt → curl upload` chain is caught as exfiltration (taint, not regex);
  deterministic blocks are never overridden; benign calls are 98%+ auto-approved.

## EPIC-3 — Auditor (offline re-review)
Weighted-random hindsight re-sampling, independent of the CoS.
- Goal: past intakes re-sampled on a risk-weighted (not uniform) schedule, in hindsight context,
  reporting to the principal alone.
- Accept: a threshold-gamed action that "looked fine at intake" is caught in re-review; every
  claim/action traces to a hash-chained receipt.

## EPIC-4 — Vault (JIT credentials)
No standing credentials for any Tam.
- Goal: approve → Infisical issues scoped + time-to-live secret → act → auto-expire + audit.
- Accept: a Tam never holds a long-lived secret; a grant's scope and expiry are enforced and logged.

## EPIC-5 — Knowledge Navigator (right drawer)
The brain made visible and usable — browse/search/select any object into context.
- Goal: right drawer showing `Mine / Organization` context items (design-system, stencil,
  controlled-doc, policy, database, data-view, note, file, link, image, audio, …), search + browse,
  select into a bundle, and admit inputs (drag/paste/upload; audio → transcript → note).
- Accept: select a "design system" + a "policy" → scope chips show them → the chat is grounded to
  them with citations; an uploaded PDF/audio becomes a searchable context item.

## EPIC-6 — Team (CoS + specialists)
The team-of-Tams story: rename the first bot → CoS (the managing bot), add specialists, group them.
- Goal: CoS as the sole interrupter; specialist Tams with roles/scope; a group with @mention.
- Accept: the CoS can manage the roster (Rakazo's bots-manage-bots); a specialist answers scoped to
  its role.

## EPIC-7 — Ledger skin + demo/deck
The design pass and the submission artifacts.
- Goal: Ledger skin (warm paper/ink/brass, anti-AI-slop) applied; demo video + pitch deck.
- Accept: the workspace reads as Tamam (Ledger), not default Rakazo; demo + deck done for the
  4 Jan submission.
