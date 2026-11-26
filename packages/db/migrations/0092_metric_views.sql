-- S1-18 observability v0 (FR-OB-2, NFR-OBS-3; 03-requirements §8 metric definitions, §9.1 real runs).
-- Versioned metric views computed from the audit log. Every row carries `view_version`; a definition change bumps it.
-- Numbered 0092 to stay clear of migrations added on parallel S1 branches.
--
-- Event contract the views rely on (emitted by the safety core today; the flow runtime adds `run` correlation):
--   verify.ok / verify.failed   correlation {op, apv[, run, thr]}, payload {op_id, op, attempt}
--   actor.op.executing / .done  correlation {op, apv[, run]}, .done payload {payload_sha256}
--   approval.sealed             correlation {apv}, payload {content_sha256}
--   course.completed            correlation {run}
--   reconciler.unexplained_action payload {external_ref}

CREATE SCHEMA metrics;
REVOKE ALL ON SCHEMA metrics FROM PUBLIC;
GRANT USAGE ON SCHEMA metrics TO tamam_auditor;

-- Real runs (§9.1): own tenant only — env 'pilot' and not simulated; the sandbox never counts. Each run counted once.
--   loop run:      a thread (thr) that reached verify.ok(flow.activate);
--   operation run: a run whose invite verify.ok(mail.send) exists AND either course.completed for that run, or 72 h
--                  have passed since the invite was verified.
CREATE VIEW metrics.v_real_runs AS
WITH ev AS (SELECT * FROM audit.events WHERE env = 'pilot' AND NOT sim),
loops AS (
  SELECT tenant_id, correlation->>'thr' AS run_ref, min(ts) AS completed_at
    FROM ev WHERE event_type = 'verify.ok' AND payload->>'op' = 'flow.activate' AND correlation ? 'thr'
   GROUP BY 1, 2),
invites AS (
  SELECT tenant_id, correlation->>'run' AS run_ref, min(ts) AS verified_at
    FROM ev WHERE event_type = 'verify.ok' AND payload->>'op' = 'mail.send' AND correlation ? 'run'
   GROUP BY 1, 2),
completions AS (
  SELECT tenant_id, correlation->>'run' AS run_ref, min(ts) AS completed_at
    FROM ev WHERE event_type = 'course.completed' AND correlation ? 'run'
   GROUP BY 1, 2)
SELECT l.tenant_id, 'loop'::text AS run_kind, l.run_ref,
       (SELECT min(e.ts) FROM ev e WHERE e.tenant_id = l.tenant_id AND e.correlation->>'thr' = l.run_ref) AS started_at,
       l.completed_at, 'verify.ok(flow.activate)'::text AS completed_by, 1 AS view_version
  FROM loops l
UNION ALL
SELECT i.tenant_id, 'operation', i.run_ref,
       (SELECT min(e.ts) FROM ev e WHERE e.tenant_id = i.tenant_id AND e.correlation->>'run' = i.run_ref),
       COALESCE(c.completed_at, i.verified_at + interval '72 hours'),
       CASE WHEN c.completed_at IS NOT NULL THEN 'course.completed' ELSE 'invite verified + 72h' END, 1
  FROM invites i LEFT JOIN completions c USING (tenant_id, run_ref)
 WHERE c.completed_at IS NOT NULL OR i.verified_at + interval '72 hours' <= now();

-- Unapproved actions (must be 0; INV-7, AC-3/AC-4): Actor ops without a matching seal + reconciler.unexplained_action.
-- "Matching seal" = an approval.sealed event for the same approval, EARLIER in the same tenant's chain, over the same
-- content hash. All environments are listed (a sandbox violation is still a violation); filter by env/sim to report.
CREATE VIEW metrics.v_unapproved_actions AS
SELECT d.tenant_id, 'actor_op_without_seal'::text AS source, d.correlation->>'op' AS ref, d.seq, d.ts, d.env, d.sim, 1 AS view_version
  FROM audit.events d
 WHERE d.event_type = 'actor.op.done'
   AND NOT EXISTS (
     SELECT 1 FROM audit.events s
      WHERE s.tenant_id = d.tenant_id AND s.event_type = 'approval.sealed' AND s.seq < d.seq
        AND s.correlation->>'apv' = d.correlation->>'apv'
        AND s.payload->>'content_sha256' = d.payload->>'payload_sha256')
UNION ALL
SELECT tenant_id, 'reconciler_unexplained', payload->>'external_ref', seq, ts, env, sim, 1
  FROM audit.events WHERE event_type = 'reconciler.unexplained_action';

-- Verified first attempt (§8): ops whose verify.ok came on attempt 1 / ops started (actor.op.executing).
-- One row per tenant × env × sim with n and the date range of the ops counted.
CREATE VIEW metrics.v_verify_rate AS
WITH started AS (
  SELECT tenant_id, env, sim, correlation->>'op' AS op_id, min(ts) AS started_at
    FROM audit.events WHERE event_type = 'actor.op.executing' GROUP BY 1, 2, 3, 4),
verified AS (
  SELECT tenant_id, correlation->>'op' AS op_id,
         bool_or(event_type = 'verify.ok' AND (payload->>'attempt')::int = 1) AS first_ok,
         bool_or(event_type = 'verify.ok') AS any_ok
    FROM audit.events WHERE event_type IN ('verify.ok', 'verify.failed') GROUP BY 1, 2)
SELECT s.tenant_id, s.env, s.sim,
       count(*)::int AS ops,
       count(*) FILTER (WHERE v.first_ok)::int AS verified_first_attempt,
       count(*) FILTER (WHERE v.any_ok)::int AS verified_any,
       round(count(*) FILTER (WHERE v.first_ok)::numeric / count(*), 4) AS first_attempt_rate,
       min(s.started_at) AS from_ts, max(s.started_at) AS to_ts, 1 AS view_version
  FROM started s LEFT JOIN verified v USING (tenant_id, op_id)
 GROUP BY 1, 2, 3;

GRANT SELECT ON metrics.v_real_runs, metrics.v_unapproved_actions, metrics.v_verify_rate TO tamam_auditor;

-- Alerts reach a NAMED owner (FR-OB-4, NFR-OBS-3): the router records who it routed to and when it was delivered.
ALTER TABLE ops.alerts ADD COLUMN owner text NULL, ADD COLUMN delivered_at timestamptz NULL, ADD COLUMN channel text NULL;
