-- D-082 separate exact provider-helper remediation proposal. No hosted execution authorized.
BEGIN;
DO $guard$
DECLARE p record;
BEGIN
 SELECT f.oid,f.proowner,f.prorettype,f.prosecdef,f.proconfig,md5(f.prosrc) AS fingerprint
 INTO STRICT p FROM pg_proc f WHERE f.oid=to_regprocedure('public.rls_auto_enable()');
 IF current_user<>'postgres' OR pg_get_userbyid(p.proowner)<>'postgres'
 OR p.prorettype<>'event_trigger'::regtype OR NOT p.prosecdef
 OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']::text[]
 OR p.fingerprint<>'c44fb229ea8a6b0afd04a0a33261c16c'
 OR (SELECT count(*) FROM pg_event_trigger t WHERE t.evtfoid=p.oid AND t.evtname='ensure_rls' AND t.evtevent='ddl_command_end' AND t.evtenabled='O' AND pg_get_userbyid(t.evtowner)='postgres')<>1
 THEN RAISE EXCEPTION 'Provider RLS helper identity changed' USING ERRCODE='23514'; END IF;
END $guard$;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC,anon,authenticated,service_role;
DO $verify$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_function_privilege(oid,'public.rls_auto_enable()','EXECUTE'))
 OR NOT EXISTS(SELECT 1 FROM pg_event_trigger WHERE evtname='ensure_rls' AND evtenabled='O' AND evtfoid=to_regprocedure('public.rls_auto_enable()'))
 THEN RAISE EXCEPTION 'Provider RLS helper boundary failed' USING ERRCODE='23514'; END IF;
END $verify$;
COMMIT;
