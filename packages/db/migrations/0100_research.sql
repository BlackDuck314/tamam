-- research schema v0 (S2 research desk, epic E7 thin; solution-architecture §4 trifecta, research-desk synthesis):
-- one desk per thread, buckets, Tam-suggested/user prompts, sources (web results from the Research worker, or internal
-- files read through the Totul READ port), pins (source ↔ bucket), notes made of blocks with passage-level citations
-- (source id + verbatim quote + offsets into the stored source text), and findings.
-- All of it is INTERNAL state: nothing here can direct an external effect (no recipient, address or target column).

CREATE SCHEMA research;
REVOKE ALL ON SCHEMA research FROM PUBLIC;
GRANT USAGE ON SCHEMA research TO tamam_app, tamam_auditor;

CREATE TABLE research.desks (
  id text PRIMARY KEY, tenant_id text NOT NULL, thread_id text NOT NULL, topic text NOT NULL, owner_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, thread_id));

CREATE TABLE research.buckets (
  id text PRIMARY KEY, tenant_id text NOT NULL, desk_id text NOT NULL REFERENCES research.desks(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80), position int NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE research.prompts (
  id text PRIMARY KEY, tenant_id text NOT NULL, desk_id text NOT NULL REFERENCES research.desks(id),
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 400),
  origin text NOT NULL CHECK (origin IN ('tam', 'user')),
  edited boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'running', 'answered', 'no_results', 'failed')),
  position int NOT NULL, deleted_at timestamptz NULL, last_run_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now());

-- A source card. `url_text` is shown as TEXT, never a link. `body_text` is the sanitised plain text the worker fetched
-- (capped); citations quote it verbatim and point at it by offset. `flags` are the untrusted-content heuristics
-- (E7-S3); `flagged_quote` is the offending passage, displayed as quoted text only.
CREATE TABLE research.sources (
  id text PRIMARY KEY, tenant_id text NOT NULL, desk_id text NOT NULL REFERENCES research.desks(id),
  prompt_id text NULL REFERENCES research.prompts(id),
  kind text NOT NULL CHECK (kind IN ('web', 'file')),
  title text NOT NULL, publisher text NOT NULL, published text NULL, url_text text NULL,
  excerpt text NOT NULL, body_text text NOT NULL,
  content_sha256 bytea NOT NULL CHECK (octet_length(content_sha256) = 32),
  flags text[] NOT NULL DEFAULT '{}', flagged_quote text NULL,
  state text NOT NULL DEFAULT 'result' CHECK (state IN ('result', 'pinned', 'discarded')),
  in_scope boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (desk_id, content_sha256));

CREATE TABLE research.pins (
  tenant_id text NOT NULL, source_id text NOT NULL REFERENCES research.sources(id), bucket_id text NOT NULL REFERENCES research.buckets(id),
  pinned_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (source_id, bucket_id));

-- A bucket note: one row per draft (version). `sources_changed_*` is the stale-artefact flag ("new sources since this
-- was made"): bumped whenever the bucket's pinned set changes after the note was drafted.
CREATE TABLE research.notes (
  id text PRIMARY KEY, tenant_id text NOT NULL, desk_id text NOT NULL REFERENCES research.desks(id),
  bucket_id text NOT NULL REFERENCES research.buckets(id), version int NOT NULL CHECK (version >= 1),
  uncited_count int NOT NULL DEFAULT 0, sources_changed_count int NOT NULL DEFAULT 0, sources_changed_at timestamptz NULL,
  call_ids text[] NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bucket_id, version));

CREATE TABLE research.note_blocks (
  tenant_id text NOT NULL, note_id text NOT NULL REFERENCES research.notes(id), idx int NOT NULL,
  text text NOT NULL, uncited boolean NOT NULL, PRIMARY KEY (note_id, idx));

-- Passage-level citation stored ON the block: source + verbatim quote + [start,end) offsets into sources.body_text.
CREATE TABLE research.citations (
  tenant_id text NOT NULL, note_id text NOT NULL, block_idx int NOT NULL, n int NOT NULL,
  source_id text NOT NULL REFERENCES research.sources(id),
  quote text NOT NULL, start_offset int NOT NULL CHECK (start_offset >= 0), end_offset int NOT NULL CHECK (end_offset > start_offset),
  flags text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (note_id, block_idx, n),
  FOREIGN KEY (note_id, block_idx) REFERENCES research.note_blocks(note_id, idx));

CREATE TABLE research.findings (
  id text PRIMARY KEY, tenant_id text NOT NULL, desk_id text NOT NULL REFERENCES research.desks(id),
  bucket_id text NOT NULL REFERENCES research.buckets(id), note_id text NOT NULL REFERENCES research.notes(id),
  text text NOT NULL, source_ids text[] NOT NULL CHECK (cardinality(source_ids) >= 1),
  created_at timestamptz NOT NULL DEFAULT now());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['desks', 'buckets', 'prompts', 'sources', 'pins', 'notes', 'note_blocks', 'citations', 'findings'] LOOP
    EXECUTE format('ALTER TABLE research.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON research.%I
      USING (tenant_id = current_setting('app.tenant_id', true))
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA research FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA research TO tamam_app;
-- Unpinning removes a pin row; nothing else is ever deleted.
GRANT DELETE ON research.pins TO tamam_app;
GRANT SELECT ON ALL TABLES IN SCHEMA research TO tamam_auditor;
