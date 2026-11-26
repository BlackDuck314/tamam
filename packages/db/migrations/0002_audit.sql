-- audit schema (solution-architecture §5.5, INV-10, FR-SC-8).
CREATE SCHEMA audit;
REVOKE ALL ON SCHEMA audit FROM PUBLIC;
GRANT USAGE ON SCHEMA audit TO tamam_app, tamam_auditor;

CREATE TABLE audit.events (
  tenant_id      text        NOT NULL,
  seq            bigint      NOT NULL CHECK (seq >= 1),
  ts             timestamptz NOT NULL,
  correlation    jsonb       NOT NULL,                 -- {thr, run, apv, op, llm}
  component      text        NOT NULL,
  event_type     text        NOT NULL,
  actor_identity text        NOT NULL,
  payload        jsonb       NOT NULL DEFAULT '{}',
  body_sha256    bytea       NULL CHECK (body_sha256 IS NULL OR octet_length(body_sha256) = 32),
  sim            boolean     NOT NULL DEFAULT false,
  env            text        NOT NULL CHECK (env IN ('pilot', 'sandbox', 'test', 'dev', 'ci')),
  prev_hash      bytea       NOT NULL CHECK (octet_length(prev_hash) = 32),
  hash           bytea       NOT NULL CHECK (octet_length(hash) = 32),
  PRIMARY KEY (tenant_id, seq)
);
-- hash = SHA-256(prev_hash || JCS(row without hash)); computed by @tamam/audit, verified by audit verify.

-- Message bodies live OUTSIDE the chain (redactable); the chain holds only body_sha256.
CREATE TABLE audit.bodies (
  tenant_id  text        NOT NULL,
  sha256     bytea       NOT NULL CHECK (octet_length(sha256) = 32),
  body       bytea       NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, sha256),
  CHECK (sha256(body) = sha256)
);

CREATE TABLE audit.anchors (
  tenant_id text, day date, last_seq bigint, last_hash bytea, exported_to text[],
  PRIMARY KEY (tenant_id, day)
);

-- Insert-only: grants AND triggers (the trigger also binds the table owner / superusers).
REVOKE ALL ON audit.events, audit.bodies, audit.anchors FROM PUBLIC;
GRANT SELECT ON audit.events, audit.bodies, audit.anchors TO tamam_auditor;

CREATE FUNCTION audit.forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit.events is insert-only (INV-10): % rejected', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER events_insert_only BEFORE UPDATE OR DELETE ON audit.events
  FOR EACH ROW EXECUTE FUNCTION audit.forbid_mutation();
CREATE TRIGGER events_no_truncate BEFORE TRUNCATE ON audit.events
  FOR EACH STATEMENT EXECUTE FUNCTION audit.forbid_mutation();

-- Lock the tenant's chain for the rest of the transaction and return where the next event goes.
CREATE FUNCTION audit.head(p_tenant text, OUT next_seq bigint, OUT prev_hash bytea)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, audit AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('audit.events:' || p_tenant, 0));
  SELECT e.seq + 1, e.hash INTO next_seq, prev_hash
    FROM audit.events e WHERE e.tenant_id = p_tenant ORDER BY e.seq DESC LIMIT 1;
  IF next_seq IS NULL THEN
    next_seq := 1;
    prev_hash := '\x0000000000000000000000000000000000000000000000000000000000000000'::bytea;
  END IF;
END $$;

-- The only insert path. Re-checks that (seq, prev_hash) extend the current head under the lock.
CREATE FUNCTION audit.insert_event(
  p_tenant text, p_seq bigint, p_ts timestamptz, p_correlation jsonb, p_component text,
  p_event_type text, p_actor_identity text, p_payload jsonb, p_body_sha256 bytea, p_sim boolean,
  p_env text, p_prev_hash bytea, p_hash bytea) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, audit AS $$
DECLARE h record;
BEGIN
  SELECT * INTO h FROM audit.head(p_tenant);
  IF h.next_seq <> p_seq OR h.prev_hash <> p_prev_hash THEN
    RAISE EXCEPTION 'audit chain head moved: expected seq % got %', h.next_seq, p_seq
      USING ERRCODE = 'serialization_failure';
  END IF;
  INSERT INTO audit.events (tenant_id, seq, ts, correlation, component, event_type, actor_identity,
      payload, body_sha256, sim, env, prev_hash, hash)
    VALUES (p_tenant, p_seq, p_ts, p_correlation, p_component, p_event_type, p_actor_identity,
      p_payload, p_body_sha256, p_sim, p_env, p_prev_hash, p_hash);
END $$;

CREATE FUNCTION audit.put_body(p_tenant text, p_sha256 bytea, p_body bytea) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, audit AS $$
  INSERT INTO audit.bodies (tenant_id, sha256, body) VALUES (p_tenant, p_sha256, p_body)
  ON CONFLICT DO NOTHING;
$$;

REVOKE ALL ON FUNCTION audit.head(text), audit.insert_event(text, bigint, timestamptz, jsonb, text, text, text, jsonb, bytea, boolean, text, bytea, bytea), audit.put_body(text, bytea, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION audit.head(text), audit.insert_event(text, bigint, timestamptz, jsonb, text, text, text, jsonb, bytea, boolean, text, bytea, bytea), audit.put_body(text, bytea, bytea) TO tamam_app;
