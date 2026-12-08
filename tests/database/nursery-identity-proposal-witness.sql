-- Disposable only. Schema-only verification, no live provider sessions.
DO $check$
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND c.relrowsecurity)<>51 THEN RAISE EXCEPTION 'Identity proposal RLS inventory'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND c.relname LIKE 'identity_%' AND r.rolname IN ('anon','authenticated','service_role','root_booking_reader') AND CASE WHEN c.relkind='r' THEN has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') ELSE false END) THEN RAISE EXCEPTION 'Unexpected identity table access'; END IF;
 IF EXISTS(SELECT 1 FROM root_private.identity_claims) OR EXISTS(SELECT 1 FROM root_private.identity_revision) THEN RAISE EXCEPTION 'Identity proposal seeded data'; END IF;
END $check$;
BEGIN;
INSERT INTO root_private.identity_session_denials VALUES ('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','2030-01-01T12:00:00Z');
DO $check$
BEGIN
 BEGIN
  UPDATE root_private.identity_session_denials SET revoked_at='2030-01-01T13:00:00Z';
  RAISE EXCEPTION 'Revocation mutated';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  DELETE FROM root_private.identity_session_denials;
  RAISE EXCEPTION 'Revocation deleted';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $check$;
INSERT INTO root_private.accounts(id,auth_subject,status) VALUES ('nursery-identity-account','30000000-0000-4000-8000-000000000003','active');
INSERT INTO root_private.customers(id,account_id,name,email) VALUES ('nursery-identity-guest',NULL,'Synthetic guest','guest@example.invalid');
INSERT INTO root_private.identity_claims(id,purpose,customer_id,subject,session_id,email,issued_at,expires_at) VALUES
 ('nursery-claim','customer-claim','nursery-identity-guest','30000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000005','guest@example.invalid','2030-01-01T12:00:00Z','2030-01-01T12:30:00Z');
UPDATE root_private.identity_claims SET consumed_at='2030-01-01T12:01:00Z' WHERE id='nursery-claim';
DO $check$
BEGIN
 BEGIN
  UPDATE root_private.identity_claims SET consumed_at=NULL WHERE id='nursery-claim';
  RAISE EXCEPTION 'Claim replay reopened';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  DELETE FROM root_private.identity_claims WHERE id='nursery-claim';
  RAISE EXCEPTION 'Claim history deleted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE root_private.accounts SET auth_subject=NULL WHERE id='nursery-identity-account';
  RAISE EXCEPTION 'Provider binding cleared';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE root_private.accounts SET auth_subject='30000000-0000-4000-8000-000000000006' WHERE id='nursery-identity-account';
  RAISE EXCEPTION 'Provider binding replaced';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $check$;
ROLLBACK;
SELECT 'IDENTITY_SCHEMA_PROPOSAL_OK';
