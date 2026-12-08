-- Disposable fixture only. Emulate separate extension owner and non-superuser
-- migration executor; roles have no login, no password or hosted counterpart.
CREATE ROLE supabase_admin NOLOGIN SUPERUSER;
CREATE ROLE nursery_migrator NOLOGIN NOSUPERUSER CREATEROLE BYPASSRLS;
GRANT CREATE ON DATABASE nursery_evergreen TO nursery_migrator;
