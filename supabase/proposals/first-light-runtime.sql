-- D-096 disposable candidate only. No password, provider configuration or hosted application.
BEGIN;
DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='root_identity_runtime_login') OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='root_identity_runtime_guarded' AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb) THEN RAISE EXCEPTION 'Unexpected runtime role baseline'; END IF;
END $check$;
CREATE ROLE root_identity_runtime_login LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD NULL;
GRANT root_identity_runtime_guarded TO root_identity_runtime_login WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
DO $check$
DECLARE login_oid oid; guard_oid oid;
BEGIN
 SELECT oid INTO STRICT login_oid FROM pg_roles WHERE rolname='root_identity_runtime_login';
 SELECT oid INTO STRICT guard_oid FROM pg_roles WHERE rolname='root_identity_runtime_guarded';
 IF (SELECT count(*) FROM pg_auth_members WHERE member=login_oid)<>1 OR NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=login_oid AND roleid=guard_oid AND NOT admin_option AND NOT inherit_option AND set_option) OR EXISTS(SELECT 1 FROM pg_roles WHERE oid=login_oid AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit OR NOT rolcanlogin)) THEN RAISE EXCEPTION 'Unexpected runtime membership'; END IF;
 IF EXISTS(SELECT 1 FROM pg_namespace WHERE nspname LIKE 'root_%' AND has_schema_privilege(login_oid,oid,'USAGE,CREATE')) OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname LIKE 'root_%' AND c.relkind IN ('r','v') AND has_table_privilege(login_oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) THEN RAISE EXCEPTION 'Direct runtime login privileges'; END IF;
END $check$;
COMMIT;
