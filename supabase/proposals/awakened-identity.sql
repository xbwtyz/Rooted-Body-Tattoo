-- D-082 exact proposed migration body; disposable CI only. Not a hosted migration.
BEGIN;
SET LOCAL search_path=pg_catalog,root_private;
CREATE TABLE root_private.identity_revision (
 singleton boolean PRIMARY KEY CHECK(singleton), revision safe_revision NOT NULL, clock instant NOT NULL
);
CREATE TABLE root_private.identity_invitations (
 id domain_id PRIMARY KEY, account_id domain_id NOT NULL, artist_id domain_id NOT NULL,
 email text NOT NULL CHECK(length(email)<=254 AND email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 issued_by domain_id NOT NULL, issuer_role text NOT NULL DEFAULT 'management' CHECK(issuer_role='management'),
 issued_at instant NOT NULL, expires_at instant NOT NULL, used_at instant, revoked_at instant,
 FOREIGN KEY(artist_id,account_id) REFERENCES artist_profiles(id,account_id),
 FOREIGN KEY(issued_by,issuer_role) REFERENCES account_roles(account_id,role),
 CHECK(expires_at=issued_at+interval '72 hours'),
 CHECK(used_at IS NULL OR (used_at>=issued_at AND used_at<expires_at)),
 CHECK(revoked_at IS NULL OR revoked_at>=issued_at),CHECK(used_at IS NULL OR revoked_at IS NULL)
);
CREATE TABLE root_private.identity_claims (
 id domain_id PRIMARY KEY, purpose text NOT NULL CHECK(purpose IN ('artist-invitation','customer-claim')),
 invitation_id domain_id REFERENCES identity_invitations(id), customer_id domain_id REFERENCES customers(id),
 subject uuid NOT NULL, session_id uuid NOT NULL,
 email text NOT NULL CHECK(length(email)<=254 AND email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 issued_at instant NOT NULL, expires_at instant NOT NULL, consumed_at instant, revoked_at instant,
 CHECK((purpose='artist-invitation' AND invitation_id IS NOT NULL AND customer_id IS NULL) OR (purpose='customer-claim' AND invitation_id IS NULL AND customer_id IS NOT NULL)),
 CHECK(expires_at>issued_at),CHECK(consumed_at IS NULL OR (consumed_at>=issued_at AND consumed_at<expires_at)),
 CHECK(revoked_at IS NULL OR revoked_at>=issued_at),CHECK(consumed_at IS NULL OR revoked_at IS NULL)
);
CREATE TABLE root_private.identity_session_denials (
 session_id uuid PRIMARY KEY, subject uuid NOT NULL, revoked_at instant NOT NULL
);
CREATE TABLE root_private.identity_audit (
 revision safe_revision PRIMARY KEY CHECK(revision>0), at instant NOT NULL,
 actor_account_id domain_id NOT NULL REFERENCES accounts(id), target_account_id domain_id NOT NULL REFERENCES accounts(id),
 action text NOT NULL CHECK(action IN ('artist.invite','artist.accept','artist.deactivate','customer.link')), target_id domain_id NOT NULL
);
CREATE TABLE root_private.identity_resolution_flags (
 case_id domain_id PRIMARY KEY REFERENCES booking_cases(id), flagged_at instant NOT NULL
);
CREATE TRIGGER identity_audit_immutable BEFORE UPDATE OR DELETE ON identity_audit FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
CREATE TRIGGER identity_denial_immutable BEFORE UPDATE OR DELETE ON identity_session_denials FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
CREATE TRIGGER identity_invitation_identity BEFORE UPDATE ON identity_invitations FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('id','account_id','artist_id','email','issued_by','issuer_role','issued_at','expires_at');
CREATE TRIGGER identity_claim_identity BEFORE UPDATE ON identity_claims FOR EACH ROW EXECUTE FUNCTION root_private.reject_identity_change('id','purpose','invitation_id','customer_id','subject','session_id','email','issued_at','expires_at');
-- Once a provider subject is linked, its account binding cannot be silently
-- cleared or replaced. A separately ratified recovery procedure is required.
CREATE FUNCTION root_private.identity_subject_once() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 IF OLD.auth_subject IS NOT NULL AND NEW.auth_subject IS DISTINCT FROM OLD.auth_subject
 THEN RAISE EXCEPTION 'Provider subject already bound' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER identity_subject_once BEFORE UPDATE ON root_private.accounts FOR EACH ROW EXECUTE FUNCTION root_private.identity_subject_once();
CREATE FUNCTION root_private.identity_terminal_once() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
 IF ((to_jsonb(OLD)->>TG_ARGV[0]) IS NOT NULL OR OLD.revoked_at IS NOT NULL)
 AND ((to_jsonb(NEW)->TG_ARGV[0]) IS DISTINCT FROM (to_jsonb(OLD)->TG_ARGV[0]) OR NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
 THEN RAISE EXCEPTION 'Identity evidence already terminal' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER identity_invitation_terminal BEFORE UPDATE ON identity_invitations FOR EACH ROW EXECUTE FUNCTION root_private.identity_terminal_once('used_at');
CREATE TRIGGER identity_claim_terminal BEFORE UPDATE ON identity_claims FOR EACH ROW EXECUTE FUNCTION root_private.identity_terminal_once('consumed_at');
CREATE TRIGGER identity_invitation_no_delete BEFORE DELETE ON identity_invitations FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
CREATE TRIGGER identity_claim_no_delete BEFORE DELETE ON identity_claims FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
REVOKE ALL ON FUNCTION root_private.identity_subject_once(),root_private.identity_terminal_once() FROM PUBLIC,root_booking_reader;
-- No existing account mutation, auth.users hook, provider session table access,
-- role creation, seed records, new API policy or runtime privilege grant.
DO $boundary$
DECLARE t text; r record; nsp oid;
BEGIN
 SELECT oid INTO STRICT nsp FROM pg_namespace WHERE nspname='root_private';
 FOR r IN SELECT oid,rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION root_private.identity_subject_once(),root_private.identity_terminal_once() FROM %I',r.rolname);
  IF has_function_privilege(r.oid,'root_private.identity_subject_once()','EXECUTE') OR has_function_privilege(r.oid,'root_private.identity_terminal_once()','EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected identity routine privileges' USING ERRCODE='23514'; END IF;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['identity_revision','identity_invitations','identity_claims','identity_session_denials','identity_audit','identity_resolution_flags'] LOOP
  EXECUTE format('ALTER TABLE root_private.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON root_private.%I FROM PUBLIC,root_booking_reader',t);
  FOR r IN SELECT oid,rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
   EXECUTE format('REVOKE ALL ON root_private.%I FROM %I',t,r.rolname);
   IF has_schema_privilege(r.oid,nsp,'USAGE,CREATE')
      OR has_table_privilege(r.oid,format('root_private.%I',t),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR has_any_column_privilege(r.oid,format('root_private.%I',t),'SELECT,INSERT,UPDATE,REFERENCES')
   THEN RAISE EXCEPTION 'Unexpected identity table privileges' USING ERRCODE='23514'; END IF;
  END LOOP;
 END LOOP;
END $boundary$;
COMMIT;
