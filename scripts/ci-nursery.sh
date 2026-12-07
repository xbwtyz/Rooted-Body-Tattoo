#!/usr/bin/env bash
# Only the fixed disposable CI container and synthetic database names are permitted.
set -euo pipefail
mode="${1:?witness required}"
case "$mode" in foundation|transactions|finance|evergreen|storm|tournament) ;; *) exit 2;; esac
docker pull postgres:17
docker image inspect postgres:17 --format '{{json .RepoDigests}}'
docker run --detach --name nursery-db --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
test "$(docker inspect -f '{{.HostConfig.NetworkMode}}' nursery-db)" = none
test "$(docker inspect -f '{{len .HostConfig.PortBindings}}' nursery-db)" = 0
for attempt in $(seq 1 40); do
  if docker exec nursery-db pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1; then break; fi
  sleep 2
done
docker exec nursery-db pg_isready -h 127.0.0.1 -U postgres -d postgres
psql_file() {
  docker exec -i nursery-db psql -X -v ON_ERROR_STOP=1 -U postgres -h 127.0.0.1 -d "$1" < "$2"
}
psql_query() {
  docker exec nursery-db psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -h 127.0.0.1 -d "$1" -c "$2"
}
migrate() {
  local target="$1" count="$2" f
  local files=(supabase/migrations/20261206000100_root_identity.sql supabase/migrations/20261206000200_root_catalog.sql supabase/migrations/20261206000300_root_booking.sql supabase/migrations/20261206000400_root_transactions.sql supabase/migrations/20261206000500_root_finance_security.sql supabase/migrations/20261206000600_evergreen_checkpoint.sql)
  for f in "${files[@]:0:count}"; do
    if [[ "$count" == 6 ]]; then
      if [[ "$f" == *20261206000100_root_identity.sql ]]; then
        psql_file "$target" tests/database/nursery-provider-ownership.sql
      fi
      if [[ "$f" == *20261206000600_evergreen_checkpoint.sql ]]; then
        psql_file "$target" tests/database/nursery-provider-roles.sql
        # Preserve the original all-routine zero ACL witness under owner authority.
        clone "$target" nursery_boundary_owner
        psql_file nursery_boundary_owner "$f"
        test "$(psql_query nursery_boundary_owner "SELECT count(*) FROM pg_roles r CROSS JOIN pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE r.rolname IN ('anon','authenticated','service_role') AND n.nspname='root_private' AND has_function_privilege(r.oid,p.oid,'EXECUTE')")" = 0
        test "$(psql_query nursery_boundary_owner "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r' AND c.relrowsecurity")" = 45
        echo "OWNER_AUTHORITY_ZERO_ROUTINE_GRANTS"
        clone "$target" nursery_boundary_adversarial
        psql_query nursery_boundary_adversarial "CREATE FUNCTION root_private.nursery_unowned_application() RETURNS integer LANGUAGE sql AS 'SELECT 1'; GRANT EXECUTE ON FUNCTION root_private.nursery_unowned_application() TO PUBLIC;"
        failure="$(mktemp)"
        if { printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; cat "$f"; } | docker exec -i nursery-db psql -X -v ON_ERROR_STOP=1 -U postgres -h 127.0.0.1 -d nursery_boundary_adversarial >"$failure" 2>&1; then
          cat "$failure"; rm -f "$failure"; exit 1
        fi
        grep -F "Unexpected API role private routine privileges" "$failure"
        rm -f "$failure"
        test "$(psql_query nursery_boundary_adversarial "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r'")" = 42
        echo "UNOWNED_APPLICATION_ROUTINE_REJECTED"
      fi
      echo "Applying $f to $target (disposable provider-shaped CI)"
      if [[ "$f" == *20261206000400_root_transactions.sql ]]; then
        # Emulate hosted trusted-extension ownership only, in this witness.
        # The exact migration 4 remains executed in transactions/finance.
        { printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; sed 's/^CREATE EXTENSION btree_gist WITH SCHEMA root_private;$/RESET SESSION AUTHORIZATION; SET ROLE supabase_admin; CREATE EXTENSION btree_gist WITH SCHEMA root_private; RESET ROLE; SET SESSION AUTHORIZATION nursery_migrator;/' "$f"; } |
          docker exec -i nursery-db psql -X -v ON_ERROR_STOP=1 -U postgres -h 127.0.0.1 -d "$target"
      else
        { printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; cat "$f"; } |
          docker exec -i nursery-db psql -X -v ON_ERROR_STOP=1 -U postgres -h 127.0.0.1 -d "$target"
      fi
    else
      echo "Applying $f to $target (disposable CI)"
      psql_file "$target" "$f"
    fi
  done
  local expected=28
  if [[ "$count" == 4 ]]; then expected=33; elif [[ "$count" == 5 ]]; then expected=42; elif [[ "$count" == 6 ]]; then expected=45; fi
  test "$(psql_query "$target" "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='root_private' AND c.relkind='r'")" = "$expected"
  if [[ "$count" == 6 ]]; then
    test "$(psql_query "$target" "SELECT to_regprocedure('root_private.load_verified_checkpoint()') IS NOT NULL")" = t
  fi
}
newdb() { docker exec nursery-db createdb -U postgres -h 127.0.0.1 "$1"; }
clone() { docker exec nursery-db createdb -U postgres -h 127.0.0.1 -T "$1" "$2"; }
case "$mode" in
  foundation)
    psql_file postgres tests/database/nursery-capabilities.sql
    migrate postgres 3
    psql_file postgres tests/database/root-network-foundation.sql
    ;;
  transactions)
    migrate postgres 4
    node --experimental-strip-types tests/database/root-network-transactions.mjs
    ;;
  finance)
    newdb nursery_finance
    migrate nursery_finance 5
    node --experimental-strip-types tests/database/root-network-finance.mjs
    ;;
  evergreen)
    newdb nursery_evergreen
    migrate nursery_evergreen 6
    clone nursery_evergreen nursery_gateway_identity
    { printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; cat supabase/proposals/awakened-identity.sql; } | docker exec -i nursery-db psql -X -v ON_ERROR_STOP=1 -U postgres -h 127.0.0.1 -d nursery_gateway_identity
    node --experimental-strip-types tests/database/root-network-evergreen.mjs --integrity --require-provider-boundary
    # D-082: qualify separately proposed SQL without changing any applied migration.
    clone nursery_evergreen nursery_identity_proposal
    { printf 'SET SESSION AUTHORIZATION nursery_migrator;\n'; cat supabase/proposals/awakened-identity.sql; } |
      docker exec -i nursery-db psql -X -v ON_ERROR_STOP=1 -U postgres -h 127.0.0.1 -d nursery_identity_proposal
    psql_file nursery_identity_proposal tests/database/nursery-identity-proposal-witness.sql
    newdb nursery_helper_proposal
    psql_file nursery_helper_proposal tests/database/nursery-rls-helper-fixture.sql
    psql_file nursery_helper_proposal supabase/proposals/rls-helper-execute.sql
    psql_file nursery_helper_proposal tests/database/nursery-rls-helper-witness.sql
    # HI: actual transaction path in a separate empty clone; prior witnesses unchanged.
    clone nursery_boundary_owner nursery_identity_driver
    psql_file nursery_identity_driver supabase/proposals/awakened-identity.sql
    node --experimental-strip-types tests/database/heart-identity-postgres.mjs
    clone nursery_boundary_owner nursery_guardian_identity
    psql_file nursery_guardian_identity supabase/proposals/awakened-identity.sql
    node --experimental-strip-types tests/database/guardian-roots-postgres.mjs
    node --experimental-strip-types tests/database/guardian-gateway-postgres.mjs
    clone nursery_gateway_identity nursery_secret_garden
    node --experimental-strip-types tests/database/secret-garden-postgres.mjs
    ;;
  storm)
    newdb nursery_storm
    migrate nursery_storm 5
    node --experimental-strip-types tests/database/root-network-storm.mjs --integrity
    ;;
  tournament)
    size="${2:?booking size required}"
    case "$size" in 10|50|100|250|500) ;; *) exit 2;; esac
    sample="${3:-all}"
    case "$sample" in all|1|2|3) ;; *) exit 2;; esac
    newdb nursery_benchmark
    migrate nursery_benchmark 5
    clone nursery_benchmark nursery_evergreen_benchmark
    psql_file nursery_evergreen_benchmark supabase/migrations/20261206000600_evergreen_checkpoint.sql
    test "$(psql_query nursery_evergreen_benchmark "SELECT to_regprocedure('root_private.load_verified_checkpoint()') IS NOT NULL")" = t
    # Only tiny timing records are retained; no database snapshots or artifacts.
    evidence="$(mktemp)"
    trap 'rm -f "$evidence"' EXIT
    node --experimental-strip-types tests/database/root-network-storm.mjs --benchmark "$size" "$sample" | tee -a "$evidence"
    node --experimental-strip-types tests/database/root-network-evergreen.mjs --benchmark "$size" "$sample" | tee -a "$evidence"
    node scripts/ci-tournament-evidence.mjs "$evidence" "$size" "$sample"
    ;;
esac
