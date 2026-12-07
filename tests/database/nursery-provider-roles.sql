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
