-- ops schema v0 (solution-architecture §5.3): policy decisions, approvals, actor ops, brakes, verification,
-- reconciler findings, completion tokens (S1-02/03/04/15/16) and chain-verify runs (S1-22).

-- Policy needs versioned permission sets (FR-PO-1) but must still see only confirmed, own-tenant data
-- (INV-14). Like v_confirmed_facts, the view runs with its owner's rights and filters the tenant itself.
CREATE VIEW brain.v_permission_sets WITH (security_barrier = true) AS
  SELECT id, version, tenant_id, role_id, domains, action_types, recipient_classes, publish_targets, modes, sha256
  FROM brain.permission_sets
  WHERE tenant_id = current_setting('app.tenant_id', true);
GRANT SELECT ON brain.v_permission_sets TO tamam_app, tamam_policy;

CREATE SCHEMA ops;
REVOKE ALL ON SCHEMA ops FROM PUBLIC;
GRANT USAGE ON SCHEMA ops TO tamam_app, tamam_policy, tamam_auditor;

CREATE TABLE ops.policy_versions (
  id text PRIMARY KEY, sha256 bytea NOT NULL UNIQUE CHECK (octet_length(sha256) = 32), yaml text NOT NULL,
  activated_by text NOT NULL, activated_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE ops.decisions (
  id text PRIMARY KEY, tenant_id text NOT NULL, correlation_id text NOT NULL, action_type text NOT NULL,
  request jsonb NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('allow_with_owner_approval','needs_approvals','refuse')),
  rule_id text NOT NULL, required_approvers text[] NOT NULL DEFAULT '{}',
  policy_version text NOT NULL REFERENCES ops.policy_versions(id),
  permission_set text NULL, permission_version int NULL, flow_version_id text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (outcome = 'refuse' OR permission_set IS NOT NULL));

CREATE TABLE ops.approvals (
  id text PRIMARY KEY, tenant_id text NOT NULL, decision_id text NOT NULL REFERENCES ops.decisions(id),
  kind text NOT NULL CHECK (kind IN ('one_shot','standing')),
  op text NOT NULL,
  content_sha256 bytea NOT NULL CHECK (octet_length(content_sha256) = 32),  -- SHA-256(JCS(canonical))
  canonical jsonb NOT NULL,              -- the exact payload shown to approvers (canonical_ref, inline in v0)
  required_approvers text[] NOT NULL,
  flow_version_id text NULL,
  state text NOT NULL CHECK (state IN ('pending','sealed','denied','expired','revoked')),
  sealed_at timestamptz NULL, expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (state <> 'sealed' OR sealed_at IS NOT NULL));

CREATE TABLE ops.approval_signoffs (
  approval_id text NOT NULL REFERENCES ops.approvals(id), approver_id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('in_app_control','signed_link')), link_jti text UNIQUE NULL,
  decided text NOT NULL CHECK (decided IN ('approve','deny')), decided_at timestamptz NOT NULL DEFAULT now(),
  session_id text NULL, PRIMARY KEY (approval_id, approver_id));

CREATE TABLE ops.actor_allowlist (
  tenant_id text NOT NULL, op text NOT NULL,
  target_kind text NOT NULL CHECK (target_kind IN ('recipient','recipient_domain','sender','slot','path')),
  target text NOT NULL, PRIMARY KEY (tenant_id, op, target_kind, target));

CREATE TABLE ops.actor_ops (
  id text PRIMARY KEY, seq bigserial NOT NULL UNIQUE, tenant_id text NOT NULL, op text NOT NULL,
  approval_id text NOT NULL REFERENCES ops.approvals(id),        -- INV-1, structural
  run_id text NULL, idempotency_key text NOT NULL,
  payload_sha256 bytea NOT NULL CHECK (octet_length(payload_sha256) = 32),
  envelope jsonb NOT NULL, issuer text NOT NULL,
  state text NOT NULL CHECK (state IN ('queued','held','executing','done','failed','cancelled','refused')),
  refusal text NULL, external_ref text NULL, sim boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), done_at timestamptz NULL,
  UNIQUE (tenant_id, idempotency_key));
-- One-shot approvals authorise exactly one op (a second envelope over the same seal is a replay).
CREATE UNIQUE INDEX actor_ops_one_shot ON ops.actor_ops (approval_id);

-- Backstop for INV-1: an op row can only exist for a sealed approval with the same tenant, op and content hash.
CREATE FUNCTION ops.check_actor_op_seal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM ops.approvals WHERE id = NEW.approval_id;
  IF a.state <> 'sealed' OR a.tenant_id <> NEW.tenant_id OR a.op <> NEW.op OR a.content_sha256 <> NEW.payload_sha256 THEN
    RAISE EXCEPTION 'INV-1: actor op % does not match a sealed approval', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER actor_ops_sealed BEFORE INSERT ON ops.actor_ops FOR EACH ROW EXECUTE FUNCTION ops.check_actor_op_seal();

CREATE TABLE ops.verifications (
  op_id text NOT NULL REFERENCES ops.actor_ops(id), attempt int NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('ok','failed')), observed jsonb NOT NULL, at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (op_id, attempt));

CREATE TABLE ops.brakes (
  tenant_id text PRIMARY KEY, engaged boolean NOT NULL, engaged_by text NULL, engaged_at timestamptz NULL,
  reason text NULL, released_by text NULL, released_at timestamptz NULL);

CREATE TABLE ops.reconciler_findings (
  id text PRIMARY KEY, tenant_id text NOT NULL, kind text NOT NULL, external_ref text NOT NULL, detail jsonb NOT NULL,
  found_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz NULL,
  UNIQUE (tenant_id, kind, external_ref));

CREATE TABLE ops.completion_tokens (               -- FR-BP-6, §8.4
  jti text PRIMARY KEY, tenant_id text NOT NULL, run_id text NOT NULL, person_id text NOT NULL,
  course_version text NOT NULL, exp timestamptz NOT NULL, issued_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz NULL);

CREATE TABLE ops.chain_verifications (             -- S1-22 scheduled chain-verify job
  id bigserial PRIMARY KEY, tenant_id text NOT NULL, ok boolean NOT NULL, events bigint NOT NULL,
  last_seq bigint NULL, failure jsonb NULL, at timestamptz NOT NULL DEFAULT now());

-- Alert sink v0. The delivery channel is ADR-120 (open); this table is what a router fans out.
CREATE TABLE ops.alerts (
  id bigserial PRIMARY KEY, tenant_id text NOT NULL, kind text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('warning','critical')), detail jsonb NOT NULL,
  raised_at timestamptz NOT NULL DEFAULT now(), acked_at timestamptz NULL);

REVOKE ALL ON ALL TABLES IN SCHEMA ops FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA ops TO tamam_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA ops TO tamam_app;
GRANT SELECT ON ALL TABLES IN SCHEMA ops TO tamam_auditor;
-- The chain-verify job (S1-22) runs as tamam_auditor: read the chain, record the run, raise alerts.
GRANT INSERT ON ops.chain_verifications, ops.alerts TO tamam_auditor;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA ops TO tamam_auditor;
-- Policy records its own decisions (with policy + permission versions) and reads the rule versions.
GRANT SELECT ON ops.policy_versions TO tamam_policy;
GRANT INSERT ON ops.decisions TO tamam_policy;
-- ...and audits them in the same transaction.
GRANT USAGE ON SCHEMA audit TO tamam_policy;
GRANT EXECUTE ON FUNCTION audit.head(text), audit.insert_event(text, bigint, timestamptz, jsonb, text, text, text, jsonb, bytea, boolean, text, bytea, bytea), audit.put_body(text, bytea, bytea) TO tamam_policy;
