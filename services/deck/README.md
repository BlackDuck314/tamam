# services/deck

Presentation editor (epic E8 thin, storyboard scenes 4–6). Owns the `deck` schema (`0110_deck.sql`).

- `deck.ts`: the service. Outline from desk findings (gateway `research` role, untrusted nonce-tagged block), editable
  outline, slides in one house template (title + 4–8 content + sources = 6–10), per-slide citation provenance (source
  id, verbatim quote, offsets, source content hash, findings), per-slide regenerate with a source re-check, inline edit,
  reorder, exact stale detection, versions, deterministic PDF export with sha256, and the read-only ports the composer
  (`attachment`, `isCurrent`), the Actor (`bytesBySha`) and the research desk (`slidesAffected`) use.
- `pdf.ts`: a dependency-free deterministic PDF 1.4 writer for the house template (no timestamp, no /ID).
- `drafter.ts`: gateway drafter with strict schemas. `server.ts`: `/v1/deck/*` routes (mounted by services/api).
- `testing.ts`: scripted and gullible deck replies for the gateway's fake provider (test only).

No external effect: dependency-cruiser rule `deck-no-actions` keeps the Actor, composer and Totul out.
