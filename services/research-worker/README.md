# services/research-worker

The Research worker (epic E7, solution-architecture §4/§6 trifecta zone): **web access, NO private data, NO actions**.

- `src/port.ts`: the `SearchPort` / `FetchPort` it runs on. It receives only the prompt text (addresses are removed
  before any search), never a thread, a mailbox, the brain or a Totul identity.
- `src/adapters/`: real adapters (Firecrawl search + scrape, Perplexity search results, plain HTTP GET with a query-string
  strip for non-allow-listed hosts, R19). They are tested ONLY against local fake servers on 127.0.0.1.
  **Live use is PENDING-REAL** (needs Dante's spend OK and vault references for the keys).
- `src/untrusted.ts`: every fetched page passes through the Reader-style untrusted-content path: HTML becomes plain text,
  instruction-like passages are flagged and kept only as a quoted string (E7-S3). Nothing in a page can call a tool,
  send or navigate: the worker has no tool, no sender and no browser.
- `src/worker.ts`: `runPrompt` returns ≥3 source cards, a partial set, or an explicit `no_results`.

dependency-cruiser (`research-worker-no-private-data-or-actions`) forbids imports of the Totul port/sim, the Actor and
the rest of the safety core, the brain, the composer, flow services, the db package and `pg`.
