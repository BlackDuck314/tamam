-- Tamam brain kernel — migration 0001: the generic graph.
-- Domain-agnostic: a Tamam user's teams/spaces/facts/procedures are TYPED nodes/edges, not a
-- per-domain table. Trust is the two-tier model (0 proposed / 1 confirmed / 2 promoted) + quarantine.
-- No ai-staff RLS/federation/corpus coupling; this is the product's own global memory.

CREATE TABLE IF NOT EXISTS knowledge_nodes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     text NOT NULL DEFAULT 'default',
  kind          text NOT NULL,            -- 'fact' | 'decision' | 'procedure' | 'lesson' | 'incident' | 'space' | 'team' | ...
  title         text NOT NULL,
  body          text NOT NULL DEFAULT '',
  -- trust model: 0 proposed (agent-guessed) · 1 human-confirmed · 2 promoted (curated)
  tier          smallint NOT NULL DEFAULT 0 CHECK (tier IN (0,1,2)),
  quarantine    boolean NOT NULL DEFAULT false,
  -- probeable state: things whose value must be re-read from source vs. stable/historical/procedural
  probeable     boolean NOT NULL DEFAULT false,
  -- typed pointers to data owned elsewhere (brain is the INDEX, not the store)
  pointers      jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [ {schema:'lms', ref:'...'}, ... ]
  -- provenance + audit spine linkage
  created_by    text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS knowledge_edges (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     text NOT NULL DEFAULT 'default',
  source_id     uuid NOT NULL REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
  target_id     uuid NOT NULL REFERENCES knowledge_nodes(id) ON DELETE CASCADE,
  kind          text NOT NULL,            -- 'derived_from' | 'points_to' | 'contradicts' | 'supersedes' | 'part_of' | ...
  tier          smallint NOT NULL DEFAULT 0 CHECK (tier IN (0,1,2)),
  quarantine    boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS knowledge_nodes_tenant_kind ON knowledge_nodes (tenant_id, kind);
CREATE INDEX IF NOT EXISTS knowledge_nodes_tier ON knowledge_nodes (tenant_id, tier, quarantine);
CREATE INDEX IF NOT EXISTS knowledge_edges_src ON knowledge_edges (source_id);
CREATE INDEX IF NOT EXISTS knowledge_edges_tgt ON knowledge_edges (target_id);

-- The hash-chained audit spine: every mutation appends a linked, tamper-evident row.
CREATE TABLE IF NOT EXISTS brain_spine (
  seq           bigserial PRIMARY KEY,
  tenant_id     text NOT NULL DEFAULT 'default',
  entity_type   text NOT NULL,            -- 'node' | 'edge' | 'policy' | ...
  entity_id     text NOT NULL,
  op            text NOT NULL,            -- 'insert' | 'update' | 'promote' | 'quarantine' | ...
  actor         text NOT NULL DEFAULT '',
  payload       jsonb NOT NULL DEFAULT '{}'::jsonb,
  content_hash  text NOT NULL DEFAULT '',
  prev_hash     text NOT NULL DEFAULT '',
  hash          text NOT NULL DEFAULT '',
  ts            timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION brain_spine_chain() RETURNS trigger AS $$
DECLARE v_prev text; v_body text;
BEGIN
  IF TG_OP <> 'INSERT' THEN RETURN NEW; END IF;
  SELECT COALESCE(hash, repeat('0',64)) INTO v_prev FROM brain_spine ORDER BY seq DESC LIMIT 1;
  IF v_prev IS NULL THEN v_prev := repeat('0',64); END IF;
  v_body := NEW.tenant_id || E'\n' || NEW.entity_type || E'\n' || NEW.entity_id || E'\n'
            || NEW.op || E'\n' || COALESCE(NEW.payload::text,'{}') || E'\n' || COALESCE(NEW.actor,'');
  NEW.content_hash := encode(sha256(convert_to(v_body,'UTF8')),'hex');
  NEW.prev_hash := v_prev;
  NEW.hash := encode(sha256(convert_to(NEW.content_hash || NEW.prev_hash,'UTF8')),'hex');
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS brain_spine_chain_trg ON brain_spine;
CREATE TRIGGER brain_spine_chain_trg BEFORE INSERT ON brain_spine
  FOR EACH ROW EXECUTE FUNCTION brain_spine_chain();
