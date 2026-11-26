-- S1-18 / FR-OB-1: every audit event carries at least one correlation ID (a prefixed id: thr_, run_, apv_, op_, llm_,
-- req_, ...). @tamam/audit append() refuses such events first; this CHECK is the structural backstop for any writer.
-- NOT VALID: rows written before this migration are not rechecked (the chain is insert-only and must not be rewritten).
-- Numbered 0091 to stay clear of migrations added on parallel S1 branches.
CREATE FUNCTION audit.correlation_has_id(c jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT jsonb_typeof(c) = 'object' AND EXISTS (
    SELECT 1 FROM jsonb_each(c) e
     WHERE jsonb_typeof(e.value) = 'string' AND (e.value #>> '{}') ~ '^[a-z][a-z0-9]*_[A-Za-z0-9]')
$$;
ALTER TABLE audit.events ADD CONSTRAINT events_correlation_has_id CHECK (audit.correlation_has_id(correlation)) NOT VALID;
CREATE INDEX events_corr_gin ON audit.events USING gin (correlation jsonb_path_ops);
