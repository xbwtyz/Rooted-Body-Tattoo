-- D-094 proposed tenth migration. Disposable qualification only.
BEGIN;
DO $preflight$
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('root_private','root_session_vault') AND c.relkind='r' AND c.relrowsecurity)<>54 OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='root_identity_runtime_guarded' AND NOT rolcanlogin AND NOT rolbypassrls) THEN RAISE EXCEPTION 'Unexpected Open Gate baseline'; END IF;
END $preflight$;
CREATE SCHEMA root_login_guard;
REVOKE ALL ON SCHEMA root_login_guard FROM PUBLIC,anon,authenticated,service_role,authenticator,root_booking_reader,root_identity_bootstrap_guarded;
CREATE TABLE root_login_guard.buckets(
 bucket text PRIMARY KEY CHECK(bucket='global' OR bucket ~ '^[0-9a-f]{64}$'),
 window_start timestamptz NOT NULL CHECK(isfinite(window_start)),
 attempts integer NOT NULL CHECK(attempts BETWEEN 0 AND 30)
);
ALTER TABLE root_login_guard.buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON root_login_guard.buckets FROM PUBLIC,anon,authenticated,service_role,authenticator,root_booking_reader,root_identity_bootstrap_guarded,root_identity_runtime_guarded;
GRANT USAGE ON SCHEMA root_login_guard TO root_identity_runtime_guarded;
-- Candidate DEV quotas. One global row serializes admission across instances.
CREATE FUNCTION root_login_guard.admit(p_bucket text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE t timestamptz; w timestamptz; total integer; individual integer;
BEGIN
 IF p_bucket IS NULL OR p_bucket !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 INSERT INTO root_login_guard.buckets VALUES('global',clock_timestamp(),0) ON CONFLICT(bucket) DO NOTHING;
 SELECT window_start,attempts INTO STRICT w,total FROM root_login_guard.buckets WHERE bucket='global' FOR UPDATE;
 t:=clock_timestamp();
 IF t>=w+interval '60 seconds' THEN
  DELETE FROM root_login_guard.buckets WHERE bucket<>'global';
  w:=t; total:=0;
  UPDATE root_login_guard.buckets SET window_start=w,attempts=0 WHERE bucket='global';
 END IF;
 IF total>=30 THEN RETURN false; END IF;
 SELECT attempts INTO individual FROM root_login_guard.buckets WHERE bucket=p_bucket;
 IF coalesce(individual,0)>=5 THEN RETURN false; END IF;
 INSERT INTO root_login_guard.buckets VALUES(p_bucket,w,1)
 ON CONFLICT(bucket) DO UPDATE SET attempts=root_login_guard.buckets.attempts+1;
 UPDATE root_login_guard.buckets SET attempts=attempts+1 WHERE bucket='global';
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION root_login_guard.admit(text) FROM PUBLIC,anon,authenticated,service_role,authenticator,root_booking_reader,root_identity_bootstrap_guarded;
GRANT EXECUTE ON FUNCTION root_login_guard.admit(text) TO root_identity_runtime_guarded;
DO $boundary$
DECLARE r record;
BEGIN
 FOR r IN SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator','root_booking_reader','root_identity_bootstrap_guarded') LOOP
  IF has_schema_privilege(r.oid,'root_login_guard','USAGE,CREATE') OR has_table_privilege(r.oid,'root_login_guard.buckets','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_function_privilege(r.oid,'root_login_guard.admit(text)','EXECUTE') THEN RAISE EXCEPTION 'Login guard exposure'; END IF;
 END LOOP;
 IF has_schema_privilege('root_identity_runtime_guarded','root_login_guard','CREATE') OR has_table_privilege('root_identity_runtime_guarded','root_login_guard.buckets','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Login guard direct access'; END IF;
END $boundary$;
COMMIT;
