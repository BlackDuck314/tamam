-- Service roles (NOLOGIN groups; login users per service are granted membership at deploy time, S0-08).
-- Roles are cluster-wide, so creation is idempotent and tolerant of concurrent creators.
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['tamam_app', 'tamam_policy', 'tamam_auditor'] LOOP
    BEGIN
      EXECUTE format('CREATE ROLE %I NOLOGIN', r);
    EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
    END;
  END LOOP;
END $$;
