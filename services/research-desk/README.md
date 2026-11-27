# services/research-desk

Research desk (epic E7 thin, storyboard scenes 3 and 5). Owns the desk state in the `research` schema and is the only
place that combines web sources with internal files, so it has **no web access** itself: web results come from the
Research worker (`@tamam/research-worker`, web but no private data and no actions) through its `ResearchWorker` port.

- Tam-suggested prompts: 5–8 per thread topic via the model gateway `research` role (worker role: tools stripped).
- Runs: the prompt TEXT goes to the worker; ≥3 cards, a partial set or an explicit "no results" come back.
- Pins / discard / buckets / per-source scope checkboxes: internal state only (no external effect).
- Internal files (E7-S4) come from Totul Files through the READ port only (`TotulFilesRead`); never the write port.
- Bucket notes: the gateway drafts blocks with citations to PINNED, in-scope sources; `postcheck.ts` deterministically
  splits sentences, verifies each quote verbatim in the stored source text (offsets stored per block) and marks every
  factual sentence without a supporting pinned citation `uncited`. Findings are stored with their sources.
- Stale artefacts: pinning/unpinning after a note was drafted bumps `sources_changed_*` on the note.

Every state change appends an audit event in the same transaction with correlation IDs (`thr_…`, `rsd_…`).
