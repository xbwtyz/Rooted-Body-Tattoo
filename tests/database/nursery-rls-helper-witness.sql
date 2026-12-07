-- Check the exact remediation did not disable the DDL event trigger.
CREATE TABLE public.nursery_after_helper(id integer);
CREATE TABLE public.nursery_after_helper_as AS SELECT 1 AS id;
DO $check$
BEGIN
 IF (SELECT count(*) FROM pg_class WHERE oid IN ('public.nursery_after_helper'::regclass,'public.nursery_after_helper_as'::regclass) AND relrowsecurity)<>2 THEN RAISE EXCEPTION 'RLS helper no longer protects new tables'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_function_privilege(oid,'public.rls_auto_enable()','EXECUTE')) THEN RAISE EXCEPTION 'Advisor execution grants remain'; END IF;
END $check$;
SELECT 'RLS_HELPER_REMEDIATION_OK';
