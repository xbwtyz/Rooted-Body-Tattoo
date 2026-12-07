#!/usr/bin/env bash
set -euo pipefail
# Called only after original bridge TLS witness completes in isolated container.
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' bridge-tls)" = none
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' bridge-tls)" = 0
q(){ docker exec -i bridge-tls psql -X -v ON_ERROR_STOP=1 -U postgres -d "$1"; }
printf '%s\n' 'DROP ROLE root_identity_runtime_login; DROP ROLE root_identity_runtime_guarded;' | q postgres
docker exec bridge-tls createdb -U postgres bridge_identity
cat <<'SQL' | q bridge_identity
CREATE ROLE supabase_admin NOLOGIN SUPERUSER;
CREATE ROLE nursery_migrator NOLOGIN NOSUPERUSER CREATEROLE BYPASSRLS;
GRANT CREATE ON DATABASE bridge_identity TO nursery_migrator;
SQL
for f in supabase/migrations/20261206000100_root_identity.sql supabase/migrations/20261206000200_root_catalog.sql supabase/migrations/20261206000300_root_booking.sql supabase/migrations/20261206000400_root_transactions.sql supabase/migrations/20261206000500_root_finance_security.sql supabase/migrations/20261206000600_evergreen_checkpoint.sql; do
 if [[ "$f" == *20261206000600* ]]; then q bridge_identity < tests/database/nursery-provider-roles.sql; fi
 if [[ "$f" == *20261206000400* ]]; then
  { printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; sed 's/^CREATE EXTENSION btree_gist WITH SCHEMA root_private;$/RESET SESSION AUTHORIZATION; SET ROLE supabase_admin; CREATE EXTENSION btree_gist WITH SCHEMA root_private; RESET ROLE; SET SESSION AUTHORIZATION nursery_migrator;/' "$f"; } | q bridge_identity
 else
  { printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; cat "$f"; } | q bridge_identity
 fi
done
cat <<'SQL' | q bridge_identity
CREATE ROLE authenticator NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT anon,authenticated,service_role TO authenticator;
CREATE ROLE supabase_auth_admin NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA auth AUTHORIZATION supabase_auth_admin;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email varchar(255),email_confirmed_at timestamptz,is_anonymous boolean NOT NULL);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),created_at timestamptz,not_after timestamptz);
ALTER TABLE auth.users OWNER TO supabase_auth_admin;
ALTER TABLE auth.sessions OWNER TO supabase_auth_admin;
ALTER TABLE auth.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth.sessions ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA auth TO nursery_migrator;
GRANT SELECT,UPDATE ON auth.users,auth.sessions TO nursery_migrator;
SQL
for f in supabase/proposals/awakened-identity.sql supabase/proposals/guardian-takes-root.sql supabase/proposals/secret-garden.sql; do
 { printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; cat "$f"; } | q bridge_identity
done
cat <<'SQL' | q bridge_identity
SET ROLE supabase_auth_admin;
INSERT INTO auth.users VALUES('10000000-0000-4000-8000-000000000001','fixture@example.invalid',date_trunc('second',now())-interval '10 seconds',false);
INSERT INTO auth.sessions VALUES('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',date_trunc('second',now())-interval '10 seconds',now()+interval '1 hour');
RESET ROLE;
SET ROLE root_identity_bootstrap_guarded;
SELECT root_identity_gateway.guardian_bootstrap('manager-fixture','10000000-0000-4000-8000-000000000001','fixture@example.invalid','fixture-approval','20000000-0000-4000-8000-000000000001','https://dotiwyybrvdvwdkmwylu.supabase.co/auth/v1',date_trunc('second',now())-interval '1 second',date_trunc('second',now())+interval '5 minutes',date_trunc('milliseconds',now())) AS boot \gset
\if :boot
\else
\quit 1
\endif
RESET ROLE;
CREATE ROLE root_identity_runtime_login LOGIN NOINHERIT NOBYPASSRLS;
GRANT root_identity_runtime_guarded TO root_identity_runtime_login WITH INHERIT FALSE, SET TRUE;
SQL
docker exec bridge-tls mkdir -p /tmp/bridge/tests/fixtures
docker cp tests/fixtures/first-breath.mjs bridge-tls:/tmp/bridge/tests/fixtures/first-breath.mjs
docker cp tests/database/first-breath-postgres.mjs bridge-tls:/tmp/bridge/tests/database/first-breath-postgres.mjs
docker exec -w /tmp/bridge bridge-tls /tmp/bridge-node --experimental-strip-types tests/database/first-breath-postgres.mjs

# OG: separate proposal after the unchanged nine-body First Breath witness.
{ printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; cat supabase/proposals/open-gate.sql; } | q bridge_identity
cat <<'SQL' | q bridge_identity
SET ROLE supabase_auth_admin;
INSERT INTO auth.sessions VALUES
('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001',date_trunc('second',now())-interval '10 seconds',now()+interval '1 hour'),
('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001',date_trunc('second',now())-interval '10 seconds',now()+interval '1 hour');
RESET ROLE;
SQL
docker cp tests/database/open-gate-worker.mjs bridge-tls:/tmp/bridge/tests/database/open-gate-worker.mjs
node tests/browser/node_modules/playwright/cli.js install --with-deps chromium firefox
node --experimental-strip-types tests/browser/open-gate.mjs chromium
node --experimental-strip-types tests/browser/open-gate.mjs firefox
docker exec bridge-tls psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d bridge_identity -c "SELECT count(*) FROM root_private.identity_session_denials WHERE session_id IN ('20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003')" | grep -x 2
docker exec bridge-tls psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d bridge_identity -c "SELECT count(*) FROM root_login_guard.buckets WHERE bucket='global' AND attempts<=30" | grep -x 1
echo OPEN_GATE_PERSISTENT_WITNESS_OK

# FL: preserve all previous witnesses; actual mounted Next server.
bash scripts/ci-first-light.sh
