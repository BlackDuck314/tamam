-- brain schema v0 (solution-architecture §5.1; FR-BR-1/3/4/7, INV-14).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE SCHEMA brain;
REVOKE ALL ON SCHEMA brain FROM PUBLIC;
GRANT USAGE ON SCHEMA brain TO tamam_app, tamam_policy;

CREATE TABLE brain.entities (
  id text PRIMARY KEY, tenant_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('person','role','group','course','course_version',
        'enrolment','completion','resource','decision','permission_set')),
  display_name text, aliases text[] NOT NULL DEFAULT '{}',
  attrs jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX entities_display_name_trgm ON brain.entities USING gin (display_name gin_trgm_ops);
CREATE INDEX entities_tenant_kind ON brain.entities (tenant_id, kind);

-- Every assertion about an entity is a fact with provenance (FR-BR-3, T-BR-04).
CREATE TABLE brain.facts (
  id text PRIMARY KEY CHECK (id LIKE 'fct\_%'), tenant_id text NOT NULL,
  subject_id text NOT NULL REFERENCES brain.entities(id),
  predicate text NOT NULL CHECK (predicate ~ '^[a-z][a-z_]*$'),
  object_id text NULL REFERENCES brain.entities(id), object_value jsonb NULL,
  -- Provenance: where the fact came from and when it was observed. Free text is not provenance.
  source text NOT NULL CONSTRAINT facts_source_is_provenance
    CHECK (source ~ '^(totul:[a-z][a-z-]*|thread:thr_[A-Za-z0-9]+|model:[a-z][a-z0-9_-]*|human:usr_[A-Za-z0-9_]+|system:[a-z][a-z-]*)$'),
  observed_at timestamptz NOT NULL,
  confidence numeric(3,2) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  status text NOT NULL CHECK (status IN ('proposed','confirmed','rejected','superseded')),
  confirmed_by text NULL,               -- usr_.. | 'system:verifier' | 'system:directory-sync'
  confirmed_at timestamptz NULL,
  supersedes text NULL REFERENCES brain.facts(id),
  CHECK (num_nonnulls(object_id, object_value) = 1),
  CHECK (status <> 'confirmed' OR (confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)),
  CHECK (NOT (source LIKE 'model:%' AND status = 'confirmed' AND confirmed_by LIKE 'system:%')));
CREATE INDEX facts_subject ON brain.facts (tenant_id, subject_id, predicate) WHERE status = 'confirmed';
CREATE INDEX facts_object ON brain.facts (tenant_id, object_id, predicate) WHERE status = 'confirmed';

CREATE TABLE brain.permission_sets (            -- FR-BR-7, FR-PO-1
  id text, version int, tenant_id text NOT NULL, role_id text NOT NULL REFERENCES brain.entities(id),
  domains text[] NOT NULL, action_types text[] NOT NULL, recipient_classes text[] NOT NULL,
  publish_targets text[] NOT NULL, modes text[] NOT NULL,
  sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),
  created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, version));

CREATE TABLE brain.aliases (
  tenant_id text NOT NULL, phrase text NOT NULL, entity_kind text NOT NULL, resolver text NOT NULL,
  PRIMARY KEY (tenant_id, phrase));

-- Row-level security on tenant_id; `app.tenant_id` is set per transaction (ADR-102).
-- No tenant set => no rows (current_setting(..., true) returns NULL).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['entities', 'facts', 'permission_sets', 'aliases'] LOOP
    EXECUTE format('ALTER TABLE brain.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON brain.%I
      USING (tenant_id = current_setting('app.tenant_id', true))
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

-- The policy role is granted ONLY this view (INV-14, T-BR-03). The view runs with its owner's
-- rights (base tables stay unreachable), so it applies the tenant filter itself.
CREATE VIEW brain.v_confirmed_facts WITH (security_barrier = true) AS
  SELECT * FROM brain.facts
  WHERE status = 'confirmed' AND tenant_id = current_setting('app.tenant_id', true);

REVOKE ALL ON ALL TABLES IN SCHEMA brain FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON brain.entities, brain.facts, brain.permission_sets, brain.aliases TO tamam_app;
GRANT SELECT ON brain.v_confirmed_facts TO tamam_app, tamam_policy;
