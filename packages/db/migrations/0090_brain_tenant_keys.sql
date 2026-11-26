-- GitLab #37 (S2-01): brain keys are tenant-scoped. Entity, fact and permission-set ids were unique across
-- ALL tenants, so two judge sandbox sessions loading the same fixture into one database collided on ids such
-- as per_noor. Keys become (tenant_id, id) and every foreign key carries tenant_id, which also makes a
-- cross-tenant reference structurally impossible (a fact in tenant A cannot point at an entity of tenant B).
-- Numbered 0090 to stay clear of migrations added on parallel S1 branches.

ALTER TABLE brain.facts DROP CONSTRAINT facts_subject_id_fkey;
ALTER TABLE brain.facts DROP CONSTRAINT facts_object_id_fkey;
ALTER TABLE brain.facts DROP CONSTRAINT facts_supersedes_fkey;
ALTER TABLE brain.permission_sets DROP CONSTRAINT permission_sets_role_id_fkey;

ALTER TABLE brain.entities DROP CONSTRAINT entities_pkey;
ALTER TABLE brain.entities ADD CONSTRAINT entities_pkey PRIMARY KEY (tenant_id, id);

ALTER TABLE brain.facts DROP CONSTRAINT facts_pkey;
ALTER TABLE brain.facts ADD CONSTRAINT facts_pkey PRIMARY KEY (tenant_id, id);

ALTER TABLE brain.permission_sets DROP CONSTRAINT permission_sets_pkey;
ALTER TABLE brain.permission_sets ADD CONSTRAINT permission_sets_pkey PRIMARY KEY (tenant_id, id, version);

ALTER TABLE brain.facts ADD CONSTRAINT facts_subject_fkey
  FOREIGN KEY (tenant_id, subject_id) REFERENCES brain.entities (tenant_id, id);
-- MATCH SIMPLE (default): a NULL object_id / supersedes skips the check, as before.
ALTER TABLE brain.facts ADD CONSTRAINT facts_object_fkey
  FOREIGN KEY (tenant_id, object_id) REFERENCES brain.entities (tenant_id, id);
ALTER TABLE brain.facts ADD CONSTRAINT facts_supersedes_fkey
  FOREIGN KEY (tenant_id, supersedes) REFERENCES brain.facts (tenant_id, id);
ALTER TABLE brain.permission_sets ADD CONSTRAINT permission_sets_role_fkey
  FOREIGN KEY (tenant_id, role_id) REFERENCES brain.entities (tenant_id, id);

-- joined_emitted.person_id names a brain person of the same tenant.
ALTER TABLE brain.joined_emitted ADD CONSTRAINT joined_emitted_person_fkey
  FOREIGN KEY (tenant_id, person_id) REFERENCES brain.entities (tenant_id, id) NOT VALID;
