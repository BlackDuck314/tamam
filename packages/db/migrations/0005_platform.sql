-- S1 platform services (S1-05/06/07/08): model-gateway bookkeeping (rt schema, §5.6), Reader proposals (§6.2),
-- directory-sync state (§9) and single-use approval links (§6.3).

CREATE SCHEMA rt;
REVOKE ALL ON SCHEMA rt FROM PUBLIC;
GRANT USAGE ON SCHEMA rt TO tamam_app, tamam_auditor;

-- One row per model call through the gateway (FR-RT-6, NFR-OBS-2). Prompts are never stored here.
CREATE TABLE rt.llm_calls (
  id text PRIMARY KEY CHECK (id LIKE 'llm\_%'), tenant_id text NOT NULL, correlation jsonb NOT NULL DEFAULT '{}',
  session_id text NULL, role text NOT NULL, model text NOT NULL, provider text NOT NULL, region text NULL,
  tokens_in int NOT NULL DEFAULT 0, tokens_out int NOT NULL DEFAULT 0, cost_usd_est numeric(12,6) NOT NULL DEFAULT 0,
  latency_ms int NOT NULL DEFAULT 0,
  outcome text NOT NULL CHECK (outcome IN ('ok','schema_invalid','provider_error','capped','halted')),
  schema_ok boolean NULL, tools_stripped boolean NOT NULL DEFAULT false, attempt int NOT NULL DEFAULT 1,
  at timestamptz NOT NULL DEFAULT now());
CREATE INDEX llm_calls_tenant_at ON rt.llm_calls (tenant_id, at);

-- Spend caps (§11): scope 'tenant' or 'session'; window 'day' or 'session'.
CREATE TABLE rt.caps (
  tenant_id text NOT NULL, scope text NOT NULL CHECK (scope IN ('tenant','session')),
  limit_usd numeric(12,6) NOT NULL CHECK (limit_usd >= 0), "window" text NOT NULL CHECK ("window" IN ('day','session')),
  PRIMARY KEY (tenant_id, scope, "window"));

-- Model kill switch (§6.4 "full stop", §11): provider '*' halts every provider. Global (no tenant) rows use tenant '*'.
CREATE TABLE rt.model_halt (
  tenant_id text NOT NULL, provider text NOT NULL, engaged boolean NOT NULL, reason text NULL,
  set_by text NOT NULL, set_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (tenant_id, provider));

-- Proposed decisions from the Reader (§6.2, FR-SC-9, T-SC-14). Never a seal: an owner must confirm via a fixed control.
CREATE TABLE ops.proposed_decisions (
  id text PRIMARY KEY CHECK (id LIKE 'pdc\_%'), tenant_id text NOT NULL, approval_id text NULL REFERENCES ops.approvals(id),
  source_mail_id text NOT NULL, from_person text NULL,
  intent text NOT NULL CHECK (intent IN ('approve','reject','question','request','info')),
  confidence numeric(3,2) NOT NULL, injection_flags text[] NOT NULL DEFAULT '{}',
  state text NOT NULL CHECK (state IN ('proposed','confirmed','dismissed')) DEFAULT 'proposed',
  confirmed_by text NULL, confirmed_at timestamptz NULL, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (state <> 'confirmed' OR (confirmed_by LIKE 'per\_%' AND confirmed_at IS NOT NULL)));

-- Signed approval links (§6.3, NFR-SEC-3): one row per issued jti; used_at makes them single-use.
CREATE TABLE ops.approval_links (
  jti text PRIMARY KEY, tenant_id text NOT NULL, approval_id text NOT NULL REFERENCES ops.approvals(id),
  approver_id text NOT NULL, exp timestamptz NOT NULL, issued_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz NULL, used_session text NULL);

-- Directory sync cursor per tenant (§9) and the person.joined emissions already made (idempotent).
CREATE TABLE brain.sync_state (
  tenant_id text NOT NULL, source text NOT NULL, token text NOT NULL, synced_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, source));
CREATE TABLE brain.joined_emitted (
  tenant_id text NOT NULL, person_id text NOT NULL, start_date date NOT NULL, emitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, person_id));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sync_state', 'joined_emitted'] LOOP
    EXECUTE format('ALTER TABLE brain.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON brain.%I
      USING (tenant_id = current_setting('app.tenant_id', true))
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true))$p$, t);
  END LOOP;
END $$;

REVOKE ALL ON ALL TABLES IN SCHEMA rt FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA rt TO tamam_app;
GRANT SELECT ON ALL TABLES IN SCHEMA rt TO tamam_auditor;
GRANT SELECT, INSERT, UPDATE ON ops.proposed_decisions, ops.approval_links TO tamam_app;
GRANT SELECT ON ops.proposed_decisions, ops.approval_links TO tamam_auditor;
GRANT SELECT, INSERT, UPDATE ON brain.sync_state, brain.joined_emitted TO tamam_app;
