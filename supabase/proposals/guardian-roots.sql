-- D-085 candidate only. No hosted grants, roles or schema changes authorized.
-- Privileged helper ownership is a separate hosted approval gate.
BEGIN;
CREATE ROLE root_identity_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
CREATE ROLE root_identity_bootstrap NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
CREATE TABLE root_private.guardian_bootstrap_audit(
 singleton boolean PRIMARY KEY CHECK(singleton),
 account_id root_private.domain_id NOT NULL REFERENCES root_private.accounts(id),
 subject uuid NOT NULL, session_id uuid NOT NULL,
 approval_ref root_private.domain_id NOT NULL, at root_private.instant NOT NULL
);
ALTER TABLE root_private.guardian_bootstrap_audit ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER guardian_bootstrap_immutable BEFORE UPDATE OR DELETE ON root_private.guardian_bootstrap_audit FOR EACH ROW EXECUTE FUNCTION root_private.reject_history_mutation();
REVOKE ALL ON root_private.guardian_bootstrap_audit FROM PUBLIC,anon,authenticated,service_role,root_booking_reader;
-- Fixed lock order shared with HI. Read-only relations need only SHARE;
-- all coupled writes and phantoms remain excluded until transaction end.
CREATE FUNCTION root_private.guardian_lock() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
BEGIN
 LOCK TABLE root_private.identity_revision,root_private.accounts,root_private.account_roles,root_private.artist_profiles,root_private.artist_slugs,root_private.artist_settings IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE root_private.artist_current IN SHARE MODE;
 LOCK TABLE root_private.customers IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE root_private.booking_cases,root_private.appointment_requests,root_private.reservations IN SHARE MODE;
 LOCK TABLE root_private.identity_invitations,root_private.identity_claims IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE root_private.identity_session_denials IN SHARE MODE;
 LOCK TABLE root_private.identity_audit,root_private.identity_resolution_flags IN SHARE ROW EXCLUSIVE MODE;
 RETURN true;
END $fn$;
-- Narrow provider row-locking bridge. Not a public RPC; only the dedicated
-- server role may call it after provider signature verification. No auth
-- passwords, tokens, metadata or other sessions returned or mutated.
CREATE FUNCTION root_private.guardian_session(p_session uuid,p_issuer text,p_subject uuid,p_email text,p_expires timestamptz) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 SELECT jsonb_build_object('issuer',p_issuer,'sessionId',s.id,'subject',s.user_id,'active',true,
 'issuedAt',to_char(date_trunc('second',s.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
 'expiresAt',to_char(least(coalesce(s.not_after,p_expires),p_expires) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'revokedAt',NULL)
 FROM auth.sessions s JOIN auth.users u ON u.id=s.user_id
 WHERE s.id=p_session AND s.user_id=p_subject AND u.email=p_email AND u.email_confirmed_at IS NOT NULL AND u.is_anonymous=false
 AND NOT EXISTS(SELECT 1 FROM root_private.identity_session_denials d WHERE d.session_id=s.id)
 FOR SHARE OF s,u
$fn$;
CREATE FUNCTION root_private.guardian_bootstrap(p_account text,p_subject uuid,p_email text,p_approval text,p_session uuid,p_issuer text,p_issued timestamptz,p_expires timestamptz,p_now timestamptz) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE live jsonb;
BEGIN
 IF p_account IS NULL OR p_account !~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$' OR p_approval IS NULL OR p_approval !~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$'
 OR p_subject IS NULL OR p_session IS NULL OR p_email IS NULL OR p_issuer IS NULL OR p_issued IS NULL OR p_expires IS NULL OR p_now IS NULL
 OR p_now<p_issued OR p_now>=p_expires THEN RETURN false; END IF;
 PERFORM root_private.guardian_lock();
 live:=root_private.guardian_session(p_session,p_issuer,p_subject,p_email,p_expires);
 IF live IS NULL OR (live->>'issuedAt')::timestamptz>p_issued OR (live->>'expiresAt')::timestamptz<=p_now
 OR EXISTS(SELECT 1 FROM root_private.accounts) OR EXISTS(SELECT 1 FROM root_private.identity_revision)
 OR EXISTS(SELECT 1 FROM root_private.guardian_bootstrap_audit) THEN RETURN false; END IF;
 INSERT INTO root_private.accounts(id,auth_subject,status) VALUES(p_account,p_subject,'active');
 INSERT INTO root_private.account_roles(account_id,role) VALUES(p_account,'management');
 INSERT INTO root_private.identity_revision(singleton,revision,clock) VALUES(true,0,p_now);
 INSERT INTO root_private.guardian_bootstrap_audit VALUES(true,p_account,p_subject,p_session,p_approval,p_now);
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION root_private.guardian_lock(),root_private.guardian_session(uuid,text,uuid,text,timestamptz),root_private.guardian_bootstrap(text,uuid,text,text,uuid,text,timestamptz,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated,service_role,root_booking_reader;
GRANT USAGE ON SCHEMA root_private TO root_identity_runtime,root_identity_bootstrap;
GRANT EXECUTE ON FUNCTION root_private.guardian_lock() TO root_identity_runtime,root_identity_bootstrap;
GRANT EXECUTE ON FUNCTION root_private.guardian_session(uuid,text,uuid,text,timestamptz) TO root_identity_runtime;
GRANT EXECUTE ON FUNCTION root_private.guardian_bootstrap(text,uuid,text,text,uuid,text,timestamptz,timestamptz,timestamptz) TO root_identity_bootstrap;
-- Server role only. Explicit column projection, no direct auth schema grant,
-- no finance, no unrelated private customer fields or destructive commands.
GRANT SELECT(id,auth_subject,status),INSERT(id,auth_subject,status),UPDATE(auth_subject,status) ON root_private.accounts TO root_identity_runtime;
GRANT SELECT(account_id,role),INSERT(account_id,role) ON root_private.account_roles TO root_identity_runtime;
GRANT SELECT(id,account_id,engagement,display_name,biography,published),INSERT(id,account_id,engagement,display_name,biography,published) ON root_private.artist_profiles TO root_identity_runtime;
GRANT INSERT(slug,artist_id) ON root_private.artist_slugs TO root_identity_runtime;
GRANT SELECT(artist_id,revision,booking_mode,public_pricing,starting_price,deposit_kind,deposit_amount,deposit_basis_points),INSERT(artist_id,revision,booking_mode,public_pricing,starting_price,deposit_kind,deposit_amount,deposit_basis_points,current_slug) ON root_private.artist_settings TO root_identity_runtime;
GRANT SELECT(artist_id,settings_revision) ON root_private.artist_current TO root_identity_runtime;
GRANT SELECT(id,account_id,email),UPDATE(account_id) ON root_private.customers TO root_identity_runtime;
GRANT SELECT(id,artist_id,customer_id,mode) ON root_private.booking_cases TO root_identity_runtime;
GRANT SELECT(case_id,status) ON root_private.appointment_requests TO root_identity_runtime;
GRANT SELECT(case_id,status,session) ON root_private.reservations TO root_identity_runtime;
GRANT SELECT ON root_private.identity_revision,root_private.identity_invitations,root_private.identity_claims,root_private.identity_audit,root_private.identity_resolution_flags TO root_identity_runtime;
GRANT UPDATE(revision,clock) ON root_private.identity_revision TO root_identity_runtime;
GRANT INSERT(id,account_id,artist_id,email,issued_by,issued_at,expires_at,used_at,revoked_at),UPDATE(used_at,revoked_at) ON root_private.identity_invitations TO root_identity_runtime;
GRANT UPDATE(consumed_at) ON root_private.identity_claims TO root_identity_runtime;
GRANT INSERT(revision,at,actor_account_id,target_account_id,action,target_id) ON root_private.identity_audit TO root_identity_runtime;
GRANT INSERT(case_id,flagged_at) ON root_private.identity_resolution_flags TO root_identity_runtime;
DO $policies$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['accounts','account_roles','artist_profiles','artist_settings','artist_current','customers','booking_cases','appointment_requests','reservations','identity_revision','identity_invitations','identity_claims','identity_audit','identity_resolution_flags'] LOOP
  EXECUTE format('CREATE POLICY guardian_read ON root_private.%I FOR SELECT TO root_identity_runtime USING (true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['artist_profiles','artist_slugs','artist_settings','identity_invitations','identity_audit','identity_resolution_flags'] LOOP
  EXECUTE format('CREATE POLICY guardian_insert ON root_private.%I FOR INSERT TO root_identity_runtime WITH CHECK (true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['customers','identity_revision','identity_invitations','identity_claims'] LOOP
  EXECUTE format('CREATE POLICY guardian_update ON root_private.%I FOR UPDATE TO root_identity_runtime USING (true) WITH CHECK (true)',t);
 END LOOP;
END $policies$;
CREATE POLICY guardian_insert ON root_private.accounts FOR INSERT TO root_identity_runtime WITH CHECK (status IN ('invited','active'));
CREATE POLICY guardian_insert ON root_private.account_roles FOR INSERT TO root_identity_runtime WITH CHECK (role IN ('artist','customer'));
CREATE POLICY guardian_update ON root_private.accounts FOR UPDATE TO root_identity_runtime
 USING (NOT EXISTS(SELECT 1 FROM root_private.account_roles r WHERE r.account_id=accounts.id AND r.role='management'))
 WITH CHECK (NOT EXISTS(SELECT 1 FROM root_private.account_roles r WHERE r.account_id=accounts.id AND r.role='management'));
COMMIT;
