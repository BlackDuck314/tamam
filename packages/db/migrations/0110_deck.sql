-- deck schema v0 (S2 presentation editor, epic E8 thin; research/re/implications-for-tamam.md: editable outline,
-- per-slide regenerate with a source re-check, slides record which Findings/sources they came from, "N slides
-- affected" when research changes).
--
--  decks          one per research desk (= per thread); `version` bumps on EVERY content change, so an export is current
--                 only while `exports.deck_version = decks.version` (an edit after export invalidates the attachment)
--  outline_items  the editable outline (title + the findings it should draw on)
--  slides         one house template: kind title | content | sources; title, bullets (jsonb), speaker notes
--  slide_sources  per-slide provenance: the cited passage (research.citations row it came from: source + verbatim quote
--                 + offsets) and the source's content hash at generation time
--  slide_findings per-slide provenance: the findings (text at generation time) the slide drew on
--  versions       a snapshot per content change (audit trail of the deck itself)
--  exports        a rendered PDF: its bytes and sha256; the composer seals that sha256 into the mail approval
--
-- All of it is INTERNAL state: no recipient, address or target column.

CREATE SCHEMA deck;
REVOKE ALL ON SCHEMA deck FROM PUBLIC;
GRANT USAGE ON SCHEMA deck TO tamam_app, tamam_auditor;

CREATE TABLE deck.decks (
  id text PRIMARY KEY, tenant_id text NOT NULL, desk_id text NOT NULL REFERENCES research.desks(id),
  thread_id text NOT NULL, owner_id text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  version int NOT NULL DEFAULT 1 CHECK (version >= 1),
  state text NOT NULL DEFAULT 'outline' CHECK (state IN ('outline', 'slides')),
  call_ids text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, thread_id));

CREATE TABLE deck.outline_items (
  id text PRIMARY KEY, tenant_id text NOT NULL, deck_id text NOT NULL REFERENCES deck.decks(id),
  position int NOT NULL, title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  finding_ids text[] NOT NULL DEFAULT '{}', edited boolean NOT NULL DEFAULT false, deleted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE deck.slides (
  id text PRIMARY KEY, tenant_id text NOT NULL, deck_id text NOT NULL REFERENCES deck.decks(id),
  outline_item_id text NULL REFERENCES deck.outline_items(id),
  kind text NOT NULL CHECK (kind IN ('title', 'content', 'sources')),
  position int NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  -- [{ "text": "...", "cites": [1, 2], "flags": ["instruction_to_ai"] }]
  bullets jsonb NOT NULL DEFAULT '[]',
  notes text NOT NULL DEFAULT '',
  edited boolean NOT NULL DEFAULT false,
  generated_at timestamptz NULL,
  -- Stale-artefact flag (ux-spec §6): set when a provenance source/finding changed after generation; cleared by regenerate.
  stale_reason text NULL, stale_at timestamptz NULL,
  call_ids text[] NOT NULL DEFAULT '{}',
  deleted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE deck.slide_sources (
  tenant_id text NOT NULL, slide_id text NOT NULL REFERENCES deck.slides(id), n int NOT NULL,
  source_id text NOT NULL REFERENCES research.sources(id),
  note_id text NULL REFERENCES research.notes(id),
  quote text NOT NULL, start_offset int NOT NULL CHECK (start_offset >= 0), end_offset int NOT NULL CHECK (end_offset > start_offset),
  source_sha256 bytea NOT NULL CHECK (octet_length(source_sha256) = 32),
  flags text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (slide_id, n));

CREATE TABLE deck.slide_findings (
  tenant_id text NOT NULL, slide_id text NOT NULL REFERENCES deck.slides(id),
  finding_id text NOT NULL REFERENCES research.findings(id), text text NOT NULL,
  PRIMARY KEY (slide_id, finding_id));

CREATE TABLE deck.versions (
  tenant_id text NOT NULL, deck_id text NOT NULL REFERENCES deck.decks(id), version int NOT NULL,
  reason text NOT NULL, snapshot jsonb NOT NULL, actor_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deck_id, version));

CREATE TABLE deck.exports (
  id text PRIMARY KEY, tenant_id text NOT NULL, deck_id text NOT NULL REFERENCES deck.decks(id),
  deck_version int NOT NULL, format text NOT NULL CHECK (format IN ('pdf')),
  name text NOT NULL, mime text NOT NULL, bytes bytea NOT NULL, size int NOT NULL,
  sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),
  created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX exports_sha ON deck.exports (tenant_id, sha256);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['decks', 'outline_items', 'slides', 'slide_sources', 'slide_findings', 'versions', 'exports'] LOOP
    EXECUTE format('ALTER TABLE deck.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON deck.%I
      USING (tenant_id = current_setting('app.tenant_id', true))
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA deck FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA deck TO tamam_app;
-- Regenerating a slide replaces its provenance rows; nothing else is ever deleted.
GRANT DELETE ON deck.slide_sources, deck.slide_findings TO tamam_app;
-- Export bytes are immutable once written.
REVOKE UPDATE ON deck.exports FROM tamam_app;
GRANT SELECT ON ALL TABLES IN SCHEMA deck TO tamam_auditor;
