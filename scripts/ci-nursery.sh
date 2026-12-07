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
    if [[ "$f" == *20261206000600_evergreen_checkpoint.sql && "$count" == 6 ]]; then
      psql_file "$target" tests/database/nursery-provider-roles.sql
    fi
    echo "Applying $f to $target (disposable CI)"
    psql_file "$target" "$f"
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
    node --experimental-strip-types tests/database/root-network-evergreen.mjs --integrity --require-provider-boundary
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
