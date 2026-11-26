-- flow schema v0 (S1-13; solution-architecture §5.4, §8): flows, immutable versions, registration, runs, steps,
-- completion facts and owner notifications. Plus the ops changes standing approvals need (§5.3: an op under a
-- standing approval is bound to the flow version, not to a one-shot content hash).

CREATE SCHEMA flow;
REVOKE ALL ON SCHEMA flow FROM PUBLIC;
GRANT USAGE ON SCHEMA flow TO tamam_app, tamam_auditor;

CREATE TABLE flow.flows (
  id text PRIMARY KEY, tenant_id text NOT NULL, owner_id text NOT NULL, name text NOT NULL, domain text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE flow.flow_versions (
  id text PRIMARY KEY, tenant_id text NOT NULL, flow_id text NOT NULL REFERENCES flow.flows(id), version int NOT NULL CHECK (version >= 1),
  definition jsonb NOT NULL,                                     -- closed catalogue only (FR-AU-1), validated at save
  sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),       -- SHA-256(JCS(definition)): what the standing approval seals
  state text NOT NULL CHECK (state IN ('draft','pending_activation','active','paused','retired')),
  standing_approval_id text NULL REFERENCES ops.approvals(id),
  created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), activated_at timestamptz NULL,
  UNIQUE (flow_id, version),
  CHECK (state NOT IN ('active','paused') OR standing_approval_id IS NOT NULL));

-- INV-11 / T-AU-08: a version is immutable. Only its lifecycle columns move; an edit is a new version row.
CREATE FUNCTION flow.version_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'INV-11: flow versions are never deleted' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.flow_id <> OLD.flow_id OR NEW.version <> OLD.version
     OR NEW.definition <> OLD.definition OR NEW.sha256 <> OLD.sha256 OR NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'INV-11: flow version % is immutable; save a new version', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.standing_approval_id IS NOT NULL AND NEW.standing_approval_id IS DISTINCT FROM OLD.standing_approval_id THEN
    RAISE EXCEPTION 'INV-11: standing approval of % cannot be swapped', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.state = 'retired' AND NEW.state <> 'retired' THEN
    RAISE EXCEPTION 'INV-11: a retired version stays retired' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER flow_versions_immutable BEFORE UPDATE OR DELETE ON flow.flow_versions FOR EACH ROW EXECUTE FUNCTION flow.version_immutable();
-- At most one active (or paused) version per flow.
CREATE UNIQUE INDEX flow_versions_one_live ON flow.flow_versions (flow_id) WHERE state IN ('active','paused');

-- Registration (§8.2): the triggers an active version listens to. The verifier reads these back after activation.
CREATE TABLE flow.trigger_subscriptions (
  tenant_id text NOT NULL, flow_version_id text NOT NULL REFERENCES flow.flow_versions(id), trigger text NOT NULL,
  registered_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (flow_version_id, trigger));

CREATE TABLE flow.runs (
  id text PRIMARY KEY, tenant_id text NOT NULL, flow_version_id text NOT NULL REFERENCES flow.flow_versions(id),
  trigger text NOT NULL, subject_id text NOT NULL,
  state text NOT NULL CHECK (state IN ('running','waiting','done','failed','held','cancelled')),
  kind text NOT NULL CHECK (kind IN ('operation','dry_run','sandbox')),
  started_at timestamptz NOT NULL, ended_at timestamptz NULL,
  UNIQUE (flow_version_id, subject_id, kind));

CREATE TABLE flow.run_steps (
  run_id text NOT NULL REFERENCES flow.runs(id), step_key text NOT NULL,
  state text NOT NULL CHECK (state IN ('scheduled','done','skipped','refused','failed','held')),
  idempotency_key text NOT NULL UNIQUE,              -- (flow, version, person, step) (FR-AU-8); also the graphile job_key
  actor_op_id text NULL, due_at timestamptz NOT NULL, fired_at timestamptz NULL, delay_ms int NULL, detail jsonb NULL,
  PRIMARY KEY (run_id, step_key));

-- Confirmed completion facts written by the runtime on `course.completed` (the brain fact is S1-07's directory of
-- record; this table is what `not_completed` reads in v0).
CREATE TABLE flow.completions (
  tenant_id text NOT NULL, person_id text NOT NULL, course_version text NOT NULL, run_id text NOT NULL,
  completed_at timestamptz NOT NULL, PRIMARY KEY (tenant_id, person_id, course_version));

-- In-app owner notifications (tray). Internal effect: no Actor, no Totul call.
CREATE TABLE flow.notifications (
  id bigserial PRIMARY KEY, tenant_id text NOT NULL, recipient_id text NOT NULL, kind text NOT NULL, detail jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['flows', 'flow_versions', 'trigger_subscriptions', 'runs', 'completions', 'notifications'] LOOP
    EXECUTE format('ALTER TABLE flow.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON flow.%I
      USING (tenant_id = current_setting('app.tenant_id', true))
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA flow FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA flow TO tamam_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA flow TO tamam_app;
GRANT SELECT ON ALL TABLES IN SCHEMA flow TO tamam_auditor;

-- ops: ops under a standing approval carry their own (rendered) content and the flow version they run under.
ALTER TABLE ops.actor_ops ADD COLUMN content jsonb NULL, ADD COLUMN flow_version_id text NULL;
DROP INDEX ops.actor_ops_one_shot;
-- One-shot approvals still authorise exactly one op; a standing approval authorises one op per idempotency key.
CREATE UNIQUE INDEX actor_ops_one_shot ON ops.actor_ops (approval_id) WHERE flow_version_id IS NULL;

-- INV-1 backstop, now kind-aware. One-shot: same tenant/op/hash as the sealed approval, issued by the approval
-- service. Standing (INV-11): issued by the flow gate, sealed, bound to this op's flow version, which is active and
-- carries this approval; the rendered content is stored on the op row.
CREATE OR REPLACE FUNCTION ops.check_actor_op_seal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a record; v record;
BEGIN
  SELECT * INTO a FROM ops.approvals WHERE id = NEW.approval_id;
  IF a.state <> 'sealed' OR a.tenant_id <> NEW.tenant_id THEN
    RAISE EXCEPTION 'INV-1: actor op % does not match a sealed approval', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  IF a.kind = 'one_shot' THEN
    IF a.op <> NEW.op OR a.content_sha256 <> NEW.payload_sha256 OR NEW.flow_version_id IS NOT NULL OR NEW.issuer = 'svc:flow-gate' THEN
      RAISE EXCEPTION 'INV-1: actor op % does not match a sealed approval', NEW.id USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    SELECT * INTO v FROM flow.flow_versions WHERE id = NEW.flow_version_id;
    IF NEW.issuer <> 'svc:flow-gate' OR NEW.content IS NULL OR a.flow_version_id IS DISTINCT FROM NEW.flow_version_id
       OR v.state IS DISTINCT FROM 'active' OR v.standing_approval_id IS DISTINCT FROM a.id OR v.sha256 <> a.content_sha256 THEN
      RAISE EXCEPTION 'INV-11: actor op % is not bound to an active, sealed flow version', NEW.id USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
