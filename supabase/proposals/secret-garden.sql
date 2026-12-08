-- D-089 proposed ninth migration; disposable CI only.
BEGIN;
DO $guard$
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND c.relrowsecurity)<>52 OR to_regnamespace('root_identity_gateway') IS NULL OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='root_identity_runtime_guarded' AND NOT rolcanlogin AND NOT rolbypassrls) THEN RAISE EXCEPTION 'Unexpected sealed gateway baseline'; END IF;
END $guard$;
CREATE SCHEMA root_session_vault;
REVOKE ALL ON SCHEMA root_session_vault FROM PUBLIC,anon,authenticated,service_role,authenticator,root_booking_reader,root_identity_bootstrap_guarded;
CREATE TABLE root_session_vault.flows(handle_hash text PRIMARY KEY CHECK(handle_hash ~ '^[0-9a-f]{64}$'),envelope text NOT NULL CHECK(length(envelope) BETWEEN 50 AND 40000),expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)));
CREATE TABLE root_session_vault.sessions(handle_hash text PRIMARY KEY CHECK(handle_hash ~ '^[0-9a-f]{64}$'),subject uuid NOT NULL,session_id uuid NOT NULL UNIQUE,envelope text NOT NULL CHECK(length(envelope) BETWEEN 50 AND 40000),retire_at timestamptz NOT NULL CHECK(isfinite(retire_at)));
CREATE INDEX vault_flow_expiry ON root_session_vault.flows(expires_at);
CREATE INDEX vault_session_expiry ON root_session_vault.sessions(retire_at);
ALTER TABLE root_session_vault.flows ENABLE ROW LEVEL SECURITY;
ALTER TABLE root_session_vault.sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA root_session_vault FROM PUBLIC,anon,authenticated,service_role,authenticator,root_booking_reader,root_identity_bootstrap_guarded;
GRANT USAGE ON SCHEMA root_session_vault TO root_identity_runtime_guarded;
GRANT SELECT,INSERT,DELETE ON root_session_vault.flows TO root_identity_runtime_guarded;
GRANT SELECT,INSERT,DELETE,UPDATE(envelope) ON root_session_vault.sessions TO root_identity_runtime_guarded;
CREATE POLICY vault_flow_access ON root_session_vault.flows FOR ALL TO root_identity_runtime_guarded USING(true) WITH CHECK(true);
CREATE POLICY vault_session_access ON root_session_vault.sessions FOR ALL TO root_identity_runtime_guarded USING(true) WITH CHECK(true);
-- Explicit logout atomically removes this handle and adds an immutable local
-- denial. No direct grants on the existing private identity schema.
CREATE FUNCTION root_session_vault.revoke_handle(p_hash text,p_at timestamptz) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE s record;
BEGIN
 IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' OR p_at IS NULL OR NOT isfinite(p_at) THEN RETURN false; END IF;
 DELETE FROM root_session_vault.sessions WHERE handle_hash=p_hash RETURNING subject,session_id INTO s;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO root_private.identity_session_denials(session_id,subject,revoked_at) VALUES(s.session_id,s.subject,p_at) ON CONFLICT(session_id) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM root_private.identity_session_denials WHERE session_id=s.session_id AND subject=s.subject) THEN RAISE EXCEPTION 'Vault denial mismatch'; END IF;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION root_session_vault.revoke_handle(text,timestamptz) FROM PUBLIC,anon,authenticated,service_role,authenticator,root_booking_reader,root_identity_bootstrap_guarded;
GRANT EXECUTE ON FUNCTION root_session_vault.revoke_handle(text,timestamptz) TO root_identity_runtime_guarded;
DO $boundary$
DECLARE r record;
BEGIN
 FOR r IN SELECT oid,rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator','root_booking_reader','root_identity_bootstrap_guarded') LOOP
  IF has_schema_privilege(r.oid,'root_session_vault','USAGE,CREATE') OR has_function_privilege(r.oid,'root_session_vault.revoke_handle(text,timestamptz)','EXECUTE') OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_session_vault' AND c.relkind='r' AND (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) THEN RAISE EXCEPTION 'Vault boundary exposure'; END IF;
 END LOOP;
 IF has_schema_privilege('root_identity_runtime_guarded','root_private','USAGE,CREATE') OR has_schema_privilege('root_identity_runtime_guarded','root_session_vault','CREATE') THEN RAISE EXCEPTION 'Vault role exposure'; END IF;
END $boundary$;
COMMIT;
