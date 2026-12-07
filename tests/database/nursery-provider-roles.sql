-- Disposable PostgreSQL only, never hosted: emulate the three preexisting
-- Supabase API roles and inject direct grants to prove final migration revokes.
-- No login, passwords, provider JWT, real auth or runtime connection.
CREATE ROLE anon NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE authenticated NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
GRANT USAGE ON SCHEMA root_private TO anon,authenticated,service_role;
GRANT SELECT ON root_private.customers TO anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION root_private.commit_financial_batch(bigint,timestamptz,jsonb,jsonb,jsonb,jsonb,jsonb) TO anon,authenticated,service_role;
-- A leaked direct grant to a bypass-RLS role must not be rescued by RLS alone.
DO $test$
BEGIN
 IF NOT has_schema_privilege('service_role','root_private','USAGE')
 OR NOT has_table_privilege('service_role','root_private.customers','SELECT') THEN
  RAISE EXCEPTION 'Provider role drift fixture not established';
 END IF;
END $test$;

-- Reproduce the hosted mismatch against actual btree_gist membership and owner.
DO $ownership$
DECLARE nsp oid; ext_count bigint; mismatch bigint;
BEGIN
 SELECT oid INTO STRICT nsp FROM pg_namespace WHERE nspname='root_private';
 SELECT count(*) INTO ext_count FROM pg_proc p JOIN pg_depend d ON d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e' JOIN pg_extension e ON d.refclassid='pg_extension'::regclass AND d.refobjid=e.oid
 WHERE p.pronamespace=nsp AND e.extname='btree_gist' AND e.extnamespace=nsp AND e.extowner=p.proowner AND pg_get_userbyid(p.proowner)='supabase_admin' AND NOT p.prosecdef;
 IF ext_count=0 OR pg_has_role('nursery_migrator','supabase_admin','USAGE') THEN RAISE EXCEPTION 'Provider extension ownership fixture missing'; END IF;
 -- Show that the prior all-routine assertion would reject the provider state.
 SELECT count(*) INTO mismatch FROM pg_proc p JOIN pg_depend d ON d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e' JOIN pg_extension e ON d.refclassid='pg_extension'::regclass AND d.refobjid=e.oid
 WHERE p.pronamespace=nsp AND e.extname='btree_gist' AND has_function_privilege('anon',p.oid,'EXECUTE');
 IF mismatch<>ext_count THEN RAISE EXCEPTION 'Expected provider extension ACL mismatch'; END IF;
 RAISE NOTICE 'PROVIDER_EXTENSION_DRIFT_REPRODUCED routines=%',mismatch;
END $ownership$;
